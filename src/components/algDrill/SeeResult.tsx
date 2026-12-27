/** "See it from two sides": what tells the case just missed, and how it goes over many. */

import { useMemo } from "react";
import type { Frame } from "@wodzik/cubecore/core";
import { trend } from "../../logic/crossTraining/trends";
import { type LastLayer, type View, notThe, recognise } from "../../logic/recognition/cues";
import type { TrainerAttempt } from "../../types/trainer";
import { StillClock } from "../crossTraining/Clocks";
import { CueCube, CueSays, WordsMean, topColour } from "./CueCube";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

interface ResultProps {
  kind: LastLayer;
  /** "PLL Ra" */
  name: string;
  right: boolean;
  seenMs: number;
  mark: number;
  did: string | null;
  /** The algorithm was the right one, from the wrong side. */
  own: boolean;
  twoSteps: boolean;
}

/** The look is what counts, so it is the number; then whether that was a pass, and why not. */
export function SeeResult({ name, right, seenMs, mark, did, own, twoSteps }: ResultProps) {
  const passed = right && seenMs <= mark;
  const why = right
    ? `${passed ? "" : `You looked for ${(seenMs / 1000).toFixed(1)} s, the mark is ${seconds(mark)}. `}It was ${name}.`
    : own
      ? `The right algorithm, from the wrong side. This is ${name}.`
      : did
        ? `That was the algorithm for ${did}. This is ${name}.`
        : twoSteps
          ? `Two steps, and one algorithm does it. It was ${name}.`
          : `That did not solve it. This is ${name}.`;
  return (
    <div data-testid="result" data-passed={passed}>
      <StillClock ms={seenMs} />
      <p className="mt-3 max-w-[36ch] text-pretty text-[22px] text-gray-200">
        <span className="font-semibold text-white">{passed ? "Passed." : "Not passed."}</span> {why}
      </p>
    </div>
  );
}

/** The case as it was seen, and what to look at from there. `did`: the one it was taken for. */
export function WhatTellsIt({ kind, view, did, frame }: { kind: LastLayer; view: View; did: string | null; frame: Frame }) {
  const top = topColour(frame);
  const seen = useMemo(() => recognise(kind, view, top), [kind, view, top]);
  const not = useMemo(() => (did && seen && did !== seen.name ? notThe(kind, view, did, top) : null), [kind, view, did, seen, top]);
  if (!seen) return null;
  const says = seen.cue.says;
  return (
    <div className="grid grid-cols-[7rem_1fr] items-start gap-5 sm:grid-cols-[11rem_1fr]" data-testid="what-tells-it">
      <CueCube kind={kind} view={view} frame={frame} marked={says.flatMap((s) => s.at)} className="w-full" />
      <div className="flex max-w-[34ch] flex-col gap-3 text-pretty">
        <p className="text-[15px] text-gray-400">What tells it from here</p>
        <CueSays says={says} className="text-[18px] leading-snug text-gray-100" />
        <WordsMean says={says} />
        {/* which of these it is that rules the other one out; all of them: then it is said already */}
        {not && not.length < says.length && not.every((s) => says.some((x) => x.text === s.text)) && (
          <p className="text-[18px] leading-snug text-gray-300">
            {did} never has this: <span className="text-gray-100">{not.map((s) => s.text).join(", and ")}</span>.
          </p>
        )}
      </div>
    </div>
  );
}

const median = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];

/** Over many: how often right, how long the look, and the cases that hold it up. */
export function SeeTrend({ kind, attempts, mark }: { kind: LastLayer; attempts: readonly TrainerAttempt[]; mark: number }) {
  const mine = attempts.filter((a) => a.type === "ll-see" && a.slot === kind && !a.retry);
  const last = mine.slice(-20);
  if (last.length < 5) return null; // the line above says how that one went
  const looks = trend(mine.map((a) => (a.passed ? a.recognitionMs : undefined)));
  const by = new Map<string, TrainerAttempt[]>();
  for (const a of mine.slice(-300)) if (a.caseName) by.set(a.caseName, [...(by.get(a.caseName) ?? []), a].slice(-4));
  const hard = [...by]
    .filter(([, xs]) => xs.length >= 2)
    .map(([name, xs]) => ({ name, missed: xs.filter((a) => !a.passed).length, ms: median(xs.map((a) => a.recognitionMs ?? 0)) }))
    .filter((c) => c.missed >= 2 || c.ms > mark)
    .sort((a, b) => b.missed - a.missed || b.ms - a.ms)
    .slice(0, 3);
  return (
    <div className="flex flex-col gap-2 text-[18px] text-gray-300 max-w-[46ch] text-pretty" data-testid="see-trend">
      <p>
        <span className="font-semibold text-white">
          {last.filter((a) => a.passed).length} of the last {last.length} right.
        </span>{" "}
        {looks.now !== null && `You usually see it in ${seconds(looks.now)}${looks.before !== null ? `, over the ten before it was ${seconds(looks.before)}` : ""}.`}
      </p>
      {hard.length > 0 && <p>These hold you up and come up more often: {hard.map((c) => c.name).join(", ")}.</p>}
    </div>
  );
}
