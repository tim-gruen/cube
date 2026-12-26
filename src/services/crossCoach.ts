/**
 * The solution coach for the cross (contract: docs/coach/00-roadmap.md): the
 * logic is logic/crossCoach, the solving the app's one solver worker. Cross
 * only: an XCross has far more near-optimal solutions, and its steps and
 * effort would need a model of their own (`canCoach` says so).
 */

import { type Frame, type State, solvedState } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import { coachCrossWith } from "../logic/crossCoach/coach";
import type { CoachOptions, CoachedSolution } from "../logic/crossCoach/types";
import { cubecoreSolver } from "./cubecoreSolver";

export { compareWithCoached } from "../logic/crossCoach/compare";
export type { CrossComparison } from "../logic/crossCoach/compare";
export type { CoachOptions, CoachedSolution, SolutionStep } from "../logic/crossCoach/types";

/** Is there a coach for this trainer (TrainerDef id)? */
export const canCoach = (trainer: string): boolean => trainer === "cross";

/**
 * The easiest first, with the best of the four fronts for each. Includes
 * solutions up to `slack` (default 1) moves over the optimum. `state` is the
 * physical cube, `frame` how it is held; a solution that wants another side in
 * front brings its own `frame`, and its tokens are lettered for that one. []
 * when the cross is already solved. Rejects with the signal's reason when
 * aborted.
 */
export function coachCross(state: State, frame: Frame, options?: CoachOptions): Promise<CoachedSolution[]> {
  return coachCrossWith(cubecoreSolver(), state, frame, options);
}

/** Build the cross table in the worker ahead of time (~0.1 s there; the first cross scramble or length does it too). */
export async function prewarmCrossCoach(): Promise<void> {
  await cubecoreSolver()
    .stageDistance(CFOP_TRAINERS.cross(), solvedState())
    .catch(() => undefined); // only a head start: coachCross itself reports a failure
}
