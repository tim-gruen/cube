/**
 * The solution coach: from a cross to the few solutions worth learning,
 * easiest to turn first, cut into steps and with reasons. Pure but for the
 * solver it is handed (the app's worker; services/crossCoach.ts).
 *
 * Ranked by effort as the cube is HELD, since those are the letters shown.
 * Two solutions are always among those returned (given room): the easiest of
 * the optimal ones, to compare with, and the easiest of all with another side
 * in front when that is clearly easier (`otherFront`).
 */

import { type Frame, FRAMES, type State, reframe } from "@wodzik/cubecore/core";
import { type CrossSolver, crossCandidates, distinctSolutions, pacer } from "./candidates";
import { tokensOf } from "./crossModel";
import { type YTurn, Y_TURNS, afterRotation, effortOf } from "./effort";
import { type Judged, reasonsFor } from "./reasons";
import { colourName, edgeNames, edgeSteps, solutionSteps } from "./steps";
import type { CoachOptions, CoachedSolution, OtherFront } from "./types";

export const DEFAULT_LIMIT = 5;
/** Turning the cube for less than one easy move's worth is not worth mentioning. */
export const WORTH_TURNING = 1;

/** The frame after turning the whole cube held in `frame`. */
export function rotatedFrame(frame: Frame, rotation: YTurn): Frame {
  const front = { y: "R", y2: "B", "y'": "L" } as const;
  return FRAMES.find((f) => f.face.D === frame.face.D && f.face.F === frame.face[front[rotation]])!;
}

interface Ranked {
  moves: number[];
  effort: number;
  regrips: number;
  /** The best other front, whatever it saves. */
  turned: { rotation: YTurn; moves: number[]; effort: number };
}

/** One idea in its possible orders: the order that turns best. */
function easiestOrder(group: readonly number[][]): Ranked {
  const [moves, own] = group.map((m) => [m, effortOf(m)] as const).reduce((a, b) => (b[1].effort < a[1].effort ? b : a));
  const turned = Y_TURNS.map((rotation) => {
    const t = afterRotation(moves, rotation);
    return { rotation, moves: t, effort: effortOf(t).effort };
  }).reduce((a, b) => (b.effort < a.effort ? b : a));
  return { moves, ...own, turned };
}

function otherFront(r: Ranked, frame: Frame): OtherFront {
  const held = rotatedFrame(frame, r.turned.rotation);
  const tokens = tokensOf(r.turned.moves);
  return { rotation: r.turned.rotation, frameId: held.id, colour: colourName(held.face.F), tokens, alg: tokens.join(" "), effort: r.turned.effort };
}

/**
 * The easiest way of all when the solver is free to choose the front in
 * inspection: a solution's index, and the front to hold it with (null: as it
 * is). Null for an empty list.
 */
export function easiestWithAnyFront(solutions: readonly CoachedSolution[]): { index: number; front: OtherFront | null } | null {
  if (!solutions.length) return null;
  const effort = (s: CoachedSolution) => s.otherFront?.effort ?? s.effort;
  const index = solutions.reduce((best, s, i) => (effort(s) < effort(solutions[best]) ? i : best), 0);
  return { index, front: solutions[index].otherFront ?? null };
}

/** [] when the cross is already solved or `state` is not one the coach reads (centres moved). */
export async function coachCrossWith(solver: CrossSolver, state: State, frame: Frame, options: CoachOptions = {}): Promise<CoachedSolution[]> {
  options.signal?.throwIfAborted();
  const limit = Math.floor(options.limit ?? DEFAULT_LIMIT);
  if (limit < 1) return [];
  const found = await crossCandidates(reframe(state, frame), solver, options);
  if (!found?.solutions.length) return [];
  const { start, optimal } = found;

  const pace = pacer(options.signal);
  const ranked: Ranked[] = [];
  for (const group of await distinctSolutions(start, found.solutions, options.signal)) {
    await pace();
    ranked.push(easiestOrder(group));
  }
  ranked.sort((a, b) => a.effort - b.effort || a.moves.length - b.moves.length || a.moves.join().localeCompare(b.moves.join()));
  const shortest = ranked.find((r) => r.moves.length === optimal)!;
  const turned = ranked.reduce((a, b) => (b.turned.effort < a.turned.effort ? b : a));
  const must = [ranked[0], shortest, ...(turned.turned.effort <= ranked[0].effort - WORTH_TURNING ? [turned] : [])];
  const chosen = new Set([...new Set(must)].slice(0, limit));
  for (const r of ranked) {
    if (chosen.size >= limit) break;
    chosen.add(r);
  }
  const list = ranked.filter((r) => chosen.has(r));

  const names = edgeNames(frame);
  const fronts = new Map(list.filter((r) => r.turned.effort <= r.effort - WORTH_TURNING).map((r) => [r, otherFront(r, frame)]));
  const judge = (r: Ranked): Judged => ({ ...r, over: r.moves.length - optimal, steps: edgeSteps(start, r.moves), betterFront: fronts.get(r)?.colour });
  const judged = list.map(judge);
  const reference = judged[list.indexOf(shortest)] ?? judge(shortest);
  return list.map((r, i) => {
    const tokens = tokensOf(r.moves);
    const front = fronts.get(r);
    return {
      tokens,
      alg: tokens.join(" "),
      moves: tokens.length,
      over: tokens.length - optimal,
      effort: r.effort,
      reasons: reasonsFor(judged[i], judged, reference, names),
      steps: solutionSteps(start, r.moves, frame),
      ...(front ? { otherFront: front } : {}),
    };
  });
}
