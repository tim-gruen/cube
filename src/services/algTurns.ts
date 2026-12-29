/**
 * Where an algorithm went wrong in the user's solves: the same reading as a
 * drill try gets (logic/algDrill/turns), of the OLL or PLL of each solve that
 * was this case and was done, or begun, with this algorithm.
 *
 * Finding a solve's cases takes a few ms, so it goes in slices with room for
 * the page between them, over the newest SOLVES_READ solves. Nothing is stored:
 * the cases themselves are kept by logic/solveCases for the visit.
 */

import { type Face, FRAMES } from "@wodzik/cubecore/core";
import { heldMove } from "../logic/algDrill/hold";
import { type TurnTrace, readTurns, tokensOf } from "../logic/algDrill/turns";
import { computeFacts } from "../logic/insights/facts";
import { keyOfAlg } from "../logic/myAlgs/turns";
import { solveCases, stageStartOf } from "../logic/solveCases";
import { currentBoundaries } from "../hooks/useSolveInsights";
import type { SolveRecord } from "../types/solve";
import { caseSolves } from "./coachData";
import { getFacts } from "./insightStore";

const SOLVES_READ = 200;
/** At most this many tries come from solves: the drill's own are newer and more. */
const ENOUGH = 12;
const SLICE_MS = 10;

const FACE_TURN = /^[URFDLB]['2]?$/;

/** What one solve says about `alg`; null: nothing. */
export function traceOfSolve(record: SolveRecord, kind: "oll" | "pll", caseName: string, alg: string): TurnTrace | null {
  const bs = currentBoundaries(record);
  const c = solveCases(record, "CFOP", bs)[kind];
  if (c?.name !== caseName) return null;
  const of = tokensOf(alg).length;
  if (!c.done) {
    // it fell apart: the facts know how far it followed which algorithm
    const facts = getFacts(record.id) ?? computeFacts(record, bs);
    const issue = facts?.units.find((u) => u.id === kind)?.alg;
    const tokens = tokensOf(alg);
    if (issue?.kind !== "execution" || issue.alg !== alg || !tokens.every((t) => FACE_TURN.test(t))) return null;
    // its steps are counted from the first turn that is not of the top
    const lead = tokens.findIndex((t) => t[0] !== "U");
    const slip = lead + issue.step - 1;
    return slip < of ? { of, slip } : null;
  }
  // the same turns written another way are the same algorithm: read as `alg` is written
  if (c.done.alg !== alg && keyOfAlg(c.done.alg) !== keyOfAlg(alg)) return null;
  const end = bs.find((b) => b.stage === kind)?.moveIndex;
  const before = bs.find((b) => b.stage === (kind === "oll" ? "f2l-4" : "oll"))?.moveIndex;
  const face = stageStartOf(record, kind, bs)?.face as Face | undefined;
  if (end === undefined || before === undefined || !face) return null;
  const moves = record.moves.slice(before + 1 + c.done.setup, end + 1).map((m) => ({ move: m.move, at: m.relativeMs }));
  // from which side it was done, and from which turn on (the top may be turned first): where it follows furthest
  const frames = FRAMES.filter((f) => f.face.D === face);
  let turned = 0;
  while (turned < moves.length && moves[turned].move[0] === frames[0].face.U) turned++;
  let best: { trace: TurnTrace; reached: number } | null = null;
  for (const frame of frames)
    for (let from = 0; from <= turned; from++) {
      const trace = readTurns(alg, moves.slice(from).map((m) => ({ ...m, move: heldMove(m.move, frame) })));
      const reached = trace ? (trace.slip ?? of) : -1;
      if (trace && reached > (best?.reached ?? -1)) best = { trace, reached };
    }
  // off right away from every side: written another way than it was turned
  return best && best.reached > 1 ? best.trace : null;
}

/** Reads the solves in the background, newest first; `done` gets the traces oldest first. Returns how to stop it. */
export function readSolveTraces(kind: "oll" | "pll", caseName: string, alg: string, done: (traces: TurnTrace[]) => void): () => void {
  const queue = caseSolves().slice(0, SOLVES_READ);
  const found: TurnTrace[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slice = () => {
    const until = performance.now() + SLICE_MS;
    while (queue.length && found.length < ENOUGH && performance.now() < until) {
      try {
        const t = traceOfSolve(queue.shift()!, kind, caseName, alg);
        if (t) found.push(t);
      } catch {
        // one unreadable solve is no reason to stop
      }
    }
    if (queue.length && found.length < ENOUGH) timer = setTimeout(slice, 8);
    else done(found.reverse());
  };
  timer = setTimeout(slice, 200);
  return () => clearTimeout(timer);
}
