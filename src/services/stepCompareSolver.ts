/**
 * A step's alternatives (logic/insights/stepCompare.ts) through the app's
 * solver worker: up to three optimal solutions of the step's stage (warm:
 * well under a second; the pair tables are the ones pairEfficiencySolver
 * prewarms, the cross's the ones the cross length already built). Kept in
 * memory per step; a failure is forgotten, so the next open tries again.
 */

import { type CompareJob, type StepCompare, COMPARE_LIMIT, finishCompare } from "../logic/insights/stepCompare";
import { cubecoreSolver } from "./cubecoreSolver";

const cache = new Map<string, Promise<StepCompare>>();
const settled = new Map<string, StepCompare>();

/** Done already: the result, else undefined. */
export const cachedStepCompare = (key: string): StepCompare | undefined => settled.get(key);

/** `key`: names the solve, its cross face and the step's raw range (a healed solve gets a new one). */
export function loadStepCompare(key: string, job: CompareJob): Promise<StepCompare> {
  let hit = cache.get(key);
  if (!hit) {
    hit = cubecoreSolver()
      .stageSolve(job.stage, job.state, { frame: job.frame, all: true, limit: COMPARE_LIMIT })
      .then((solutions) => finishCompare(job, solutions));
    cache.set(key, hit);
    hit.then(
      (r) => settled.set(key, r),
      () => cache.delete(key)
    );
  }
  return hit;
}
