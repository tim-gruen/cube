/**
 * The example for a scramble, all of it: the crosses worth going on from
 * (crossCoach), then the solve. The slow part of the workstream (0.1 to 0.5 s),
 * so it runs in a worker (services/exampleSolve.worker).
 */

import { FRAMES, type State } from "@wodzik/cubecore/core";
import { type StageDef, stageSolver } from "@wodzik/cubecore/solve";
import type { CrossSolver } from "../crossCoach/candidates";
import { coachCrossWith } from "../crossCoach/coach";
import { pairsInOrder, solveExample } from "./solve";
import type { CrossWay, ExampleSolve, LastLayerAlgs } from "./types";

/** Crosses gone on from. A person compares a few, not eight. */
export const CROSSES = 4;

const solver: CrossSolver = {
  stageSolve: async (stage, state, o) => stageSolver(stage as StageDef).solve(state, o),
  stageDistance: async (stage, state, o) => stageSolver(stage as StageDef).distance(state, o),
};

export interface ExampleAsked {
  state: State;
  /** The cross's colour down (FRAMES id). */
  frameId: number;
  algs: LastLayerAlgs;
}
export interface ExampleFound {
  /** The easiest cross by itself; null: it was solved. */
  cross: CrossWay | null;
  solve: ExampleSolve | null;
}
/** Only the pairs of an F2L, the cross being done. */
export interface PairsAsked {
  state: State;
  /** How it is held. */
  pairsIn: number;
}
export const workOutPairs = ({ state, pairsIn }: PairsAsked) => pairsInOrder(state, pairsIn);

export async function workOut({ state, frameId, algs }: ExampleAsked): Promise<ExampleFound> {
  const found = await coachCrossWith(solver, state, FRAMES[frameId], { limit: CROSSES });
  const crosses = found.map((c): CrossWay => ({ tokens: c.tokens, frameId: (c.frame ?? FRAMES[frameId]).id, effort: c.effort, reasons: c.reasons }));
  return { cross: crosses[0] ?? null, solve: solveExample(state, crosses.length ? crosses : [{ tokens: [], frameId, effort: 0, reasons: [] }], algs) };
}
