/** "From the last pair into the OLL", "From the OLL into the PLL": how long it stopped, what there was to see before, and how it goes over many. */

import { useMemo } from "react";
import { type Frame, type State, applyMoves } from "@wodzik/cubecore/core";
import { type CornerShape, type EdgeShape, type FlowTry, type PllFlowTry, cornersOf, flowParts, flowPasses, seamOf, sideDoneFrom } from "../../logic/algDrill/flow";
import { judgedTime, markTime } from "../../logic/algDrill/judged";
import { trend } from "../../logic/crossTraining/trends";
import { viewOf } from "../../logic/recognition/cues";
import { openDrill } from "../../services/drillNav";
import type { TrainerAttempt } from "../../types/trainer";
import { SolveLine } from "../SolveLine";
import { shadesOf } from "../stageGroups";
import { QUIET } from "../crossTraining/ui";
import { CueCube } from "./CueCube";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const EDGES: Record<EdgeShape, string> = { none: "a dot, no edge", line: "a line", corner: "an L", all: "a cross" };
const CORNERS: Record<CornerShape, string> = { right: "solved", neighbours: "an adjacent swap", diagonal: "a diagonal swap" };
const PART = { f2l: "Last pair", oll: "OLL", pll: "PLL" } as const;
/** The stickers to look at: the edges on top; the corners in front and on the right. */
const LOOK_AT = { oll: [1, 3, 4, 5, 7], pll: [9, 11, 12, 14] };

interface Props {
  t: FlowTry | PllFlowTry;
  moves: readonly { move: string; at: number }[];
  /** The cube before the first turn. */
  state: State;
  frame: Frame;
  mark: number;
  /** In a block of the coach: nothing that leads away from it. */
  bare?: boolean;
}

export function FlowResult({ t, moves, state, frame, mark, bare = false }: Props) {
  const passed = flowPasses(t, mark);
  const { first, stages, name, waitMs, afterTop, twoSteps } = useMemo(() => seamOf(t), [t]);
  const kind = stages[1];
  const parts = useMemo(() => flowParts({ first, stages, waitMs }, moves), [first, stages, waitMs, moves]);
  // the top as the first part left it, from the side the second was done
  const seen = useMemo(() => {
    const turns = moves.map((m) => m.move);
    const end = "pll" in t ? t.pllTurns : t.ollTurns;
    const hold = (name && sideDoneFrom(kind, name, turns.slice(first, end), frame)) || frame;
    return { hold, view: viewOf(applyMoves(state, turns.slice(0, first).join(" ")), hold) };
  }, [t, name, kind, first, moves, state, frame]);
  const title = name && kind === "pll" ? `PLL ${name}` : name;
  return (
    <div className="flex flex-col gap-6" data-testid="result" data-passed={passed}>
      <div>
        <p className="text-[40px] font-semibold leading-tight max-w-[20ch] text-balance">
          {name === null ? (kind === "oll" ? "The pair did the OLL as well" : "The OLL did the PLL as well") : `${judgedTime(waitMs!, mark)} before the ${PART[kind]}`}
        </p>
        {title && (
          <p className="mt-2 text-[18px] text-gray-300 tabular-nums">
            <span className="font-semibold text-white">{passed ? "Passed." : "Not passed."}</span> It was {title}. Up to {markTime(mark)} counts.
          </p>
        )}
      </div>
      {(kind === "oll" || name) && (
        <div className="grid grid-cols-[7rem_1fr] items-center gap-5" data-testid={kind === "oll" ? "edges" : "corners"} data-shape={"pll" in t ? cornersOf(name!) : t.edges}>
          <CueCube kind={kind} view={seen.view} frame={seen.hold} marked={LOOK_AT[kind]} className="w-full" />
          <div className="max-w-[32ch] text-pretty">
            <p className="text-[22px] text-gray-100">
              {kind === "oll" ? "The edges on top were: " : "The corners were: "}
              <span className="font-semibold">{"pll" in t ? CORNERS[cornersOf(name!)] : EDGES[t.edges]}</span>.
            </p>
            {!passed && (
              <p className="mt-1 text-[18px] text-gray-300">
                {afterTop ? "You turned the top first and looked then. Decide where it goes, then turn it once." : kind === "oll" ? "Did you know it before the pair went in?" : "Did you know it when the OLL ended?"}
              </p>
            )}
          </div>
        </div>
      )}
      <div className="flex max-w-xl flex-col gap-2">
        <SolveLine
          parts={parts.map((p) => ({ from: p.from, to: p.to, ...(p.stage && { colour: shadesOf(p.stage)[0] }), ...(p.theStop && { label: judgedTime(waitMs!, mark) }) }))}
          description={`${seconds(parts.at(-1)!.to)} in all${waitMs === null ? "" : `, ${seconds(waitMs)} between the ${stages[0] === "f2l" ? "pair" : "OLL"} and the ${PART[kind]}`}`}
        />
        <ul className="flex flex-wrap gap-x-5 text-[15px] text-gray-400">
          {stages.map((s) => (
            <li key={s} className="flex items-center gap-2">
              <span className="size-3 rounded-sm" style={{ background: shadesOf(s)[0] }} aria-hidden /> {PART[s]}
            </li>
          ))}
        </ul>
      </div>
      {twoSteps && name && (
        <p className="flex flex-wrap items-center gap-x-3 text-[18px] text-gray-300">
          You did {title} in two steps. One algorithm does it.
          {!bare && (
            <button className={QUIET} onClick={() => openDrill({ group: kind, caseName: name })}>
              Learn {title}
            </button>
          )}
        </p>
      )}
    </div>
  );
}

/** Over many: the stop, and the part before it, which must not get slower for it. */
export function FlowTrend({ kind, attempts, mark }: { kind: "oll" | "pll"; attempts: readonly TrainerAttempt[]; mark: number }) {
  const mine = attempts.flatMap((a) => {
    const t = kind === "oll" ? a.flow : a.pllFlow;
    return t && !a.retry ? [{ ...seamOf(t), moves: a.moves }] : [];
  });
  const last = mine.slice(-10);
  if (last.length < 3) return null;
  const waits = trend(mine.map((a) => a.waitMs ?? undefined));
  const perTurn = trend(mine.flatMap((a) => (a.first > 1 ? [a.moves[a.first - 1].relativeMs / (a.first - 1)] : [])));
  const slower = perTurn.now !== null && perTurn.before !== null && perTurn.now > perTurn.before * 1.15;
  const before = kind === "oll" ? "pair" : "OLL";
  return (
    <div className="flex flex-col gap-2 max-w-[46ch] text-pretty text-[18px] text-gray-300" data-testid="flow-trend">
      <p>
        <span className="font-semibold text-white">
          {last.filter((a) => flowPasses(a, mark)).length} of the last {last.length} without a longer stop.
        </span>{" "}
        {waits.now !== null && `Between the ${before} and the ${PART[kind]} you usually stop for ${seconds(waits.now)}${waits.before !== null ? `, over the ten before it was ${seconds(waits.before)}` : ""}.`}
      </p>
      {slower && <p>Your {kind === "oll" ? "last pair" : "OLL"} got slower meanwhile. Turning it evenly is fine, stopping in it is not.</p>}
    </div>
  );
}
