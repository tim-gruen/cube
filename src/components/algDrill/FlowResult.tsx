/** "From the last pair to the end": where it stopped, the one thing to do about it, and how it goes over many. */

import { useMemo } from "react";
import { type Frame, type State, applyMoves } from "@wodzik/cubecore/core";
import { type FlowTry, flowParts, longestStop, sideDoneFrom } from "../../logic/algDrill/flow";
import { trend } from "../../logic/crossTraining/trends";
import { recognise, viewOf } from "../../logic/recognition/cues";
import { openDrill } from "../../services/drillNav";
import type { TrainerAttempt } from "../../types/trainer";
import { SolveLine } from "../SolveLine";
import { shadesOf } from "../stageGroups";
import { QUIET } from "../crossTraining/ui";
import { CueCube, CueSays, topColour } from "./CueCube";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const nameOf = (kind: "oll" | "pll", name: string) => (kind === "pll" ? `PLL ${name}` : name);

/** What to do differently in the next one: about the longer stop only. */
const NEXT = {
  oll: "Look at the edges on top while the last turns of the pair go in.",
  pll: "Look at the front and the right side while the OLL ends.",
  top: "You turned the top first and looked then. Look, decide where the top goes, then turn it once.",
};

interface Props {
  t: FlowTry;
  moves: readonly { move: string; at: number }[];
  /** The cube before the first turn. */
  state: State;
  frame: Frame;
  mark: number;
  passed: boolean;
}

export function FlowResult({ t, moves, state, frame, mark, passed }: Props) {
  const stop = longestStop(t);
  const two = (["oll", "pll"] as const).find((k) => t[k].twoSteps && t[k].name);
  const parts = useMemo(() => flowParts(t, moves), [t, moves]);
  // the case of the longer stop, as it was seen: from the side its algorithm was done
  const seen = useMemo(() => {
    if (passed || !stop) return null;
    const name = t[stop.kind].name;
    const [a, b] = stop.kind === "oll" ? [t.pairTurns, t.ollTurns] : [t.ollTurns, t.pllTurns];
    const turns = moves.map((m) => m.move);
    let from = a;
    while (from < b && turns[from][0] === frame.face.U) from++;
    const side = name && sideDoneFrom(stop.kind, name, turns.slice(from, b), frame);
    if (!side) return null;
    const view = viewOf(applyMoves(state, turns.slice(0, from).join(" ")), side);
    const found = recognise(stop.kind, view, topColour(side));
    return found && { ...found, view, side, kind: stop.kind };
  }, [passed, stop?.kind, t, moves, state, frame]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = parts.at(-1)?.to ?? 0;
  const headline = stop && stop.ms > mark ? `${seconds(stop.ms)} before the ${stop.kind.toUpperCase()}` : two ? "No long stop, but two steps" : "Without a stop";
  const LABEL = { f2l: "Last pair", oll: "OLL", pll: "PLL", auf: "" };
  const named = new Set<string>();
  return (
    <div className="flex flex-col gap-6" data-testid="result" data-passed={passed}>
      <div>
        <p className="text-[40px] font-semibold leading-tight max-w-[20ch] text-balance">{headline}</p>
        <p className="mt-2 text-[18px] text-gray-300 tabular-nums">
          {[t.oll.name, t.pll.name && nameOf("pll", t.pll.name)].filter(Boolean).join(", then ")}
          {(t.oll.name || t.pll.name) && ". "}Up to {seconds(mark)} before each counts.
        </p>
      </div>
      <div className="flex max-w-xl flex-col gap-2">
        <SolveLine
          parts={parts.map((p) => ({ from: p.from, to: p.to, ...(p.stage && { colour: shadesOf(p.stage)[0] }), ...(p.before && { label: seconds(t[p.before].waitMs!) }) }))}
          description={`${seconds(total)} in all${stop ? `, ${seconds(stop.ms)} before the ${stop.kind.toUpperCase()}` : ""}`}
        />
        <ul className="flex flex-wrap gap-x-5 text-[15px] text-gray-400">
          {parts.map((p) => {
            const label = p.stage && LABEL[p.stage];
            if (!label || named.has(label)) return null;
            named.add(label);
            return (
              <li key={label} className="flex items-center gap-2">
                <span className="size-3 rounded-sm" style={{ background: shadesOf(p.stage!)[0] }} aria-hidden /> {label}
              </li>
            );
          })}
        </ul>
      </div>
      {stop && stop.ms > mark && (
        <p className="text-[22px] max-w-[36ch] text-pretty text-gray-100" data-testid="next-time">
          {t[stop.kind].afterTop ? NEXT.top : NEXT[stop.kind]}
        </p>
      )}
      {two && (
        <p className="flex flex-wrap items-center gap-x-3 text-[18px] text-gray-300">
          You did {nameOf(two, t[two].name!)} in two steps. One algorithm does it.
          <button className={QUIET} onClick={() => openDrill({ group: two, caseName: t[two].name! })}>
            Learn {nameOf(two, t[two].name!)}
          </button>
        </p>
      )}
      {seen && !t[seen.kind].twoSteps && (
        <div className="grid grid-cols-[7rem_1fr] items-start gap-5 sm:grid-cols-[9rem_1fr]" data-testid="what-tells-it">
          <CueCube kind={seen.kind} view={seen.view} frame={seen.side} marked={seen.cue.says.flatMap((s) => s.at)} className="w-full" />
          <div className="flex max-w-[34ch] flex-col gap-2 text-pretty">
            <p className="text-[15px] text-gray-400">What tells {nameOf(seen.kind, seen.name)} from your side</p>
            <CueSays says={seen.cue.says} className="text-[18px] leading-snug text-gray-100" />
          </div>
        </div>
      )}
    </div>
  );
}

/** Over many: the two stops, now and before. */
export function FlowTrend({ attempts, mark }: { attempts: readonly TrainerAttempt[]; mark: number }) {
  const mine = attempts.filter((a) => a.type === "ll-flow" && !a.retry && a.flow);
  const last = mine.slice(-10);
  if (last.length < 3) return null;
  const line = (kind: "oll" | "pll") => {
    const w = trend(mine.map((a) => a.flow![kind].waitMs ?? undefined));
    return w.now === null ? null : `Before the ${kind.toUpperCase()} you usually stop for ${seconds(w.now)}${w.before !== null ? `, over the ten before it was ${seconds(w.before)}` : ""}.`;
  };
  return (
    <div className="flex flex-col gap-2 max-w-[46ch] text-pretty text-[18px] text-gray-300" data-testid="flow-trend">
      <p className="font-semibold text-white">
        {last.filter((a) => (longestStop(a.flow!)?.ms ?? 0) <= mark && !a.flow!.oll.twoSteps && !a.flow!.pll.twoSteps).length} of the last {last.length} without a longer stop.
      </p>
      <p>{[line("oll"), line("pll")].filter(Boolean).join(" ")}</p>
    </div>
  );
}
