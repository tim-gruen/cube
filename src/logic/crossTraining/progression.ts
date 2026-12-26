/**
 * "Adapts to you": one ladder of steps that follows the pass mark, up and down.
 *
 * First longer crosses, with all the time you like to plan. Then mixed ones,
 * like real solves. Then the same with a limit: 15, 10, 8 s (planning well
 * comes before planning fast; docs/coach/01-research.md, 2.2 A). Free mode has
 * no clock and stops at mixed.
 *
 * Counted over the last ten attempts on the present step: eight passes and the
 * next step comes, six misses and it goes back one. In between is where
 * practice works best, so it stays. Both are decided as soon as they are
 * certain (six misses out of seven is enough). After a change the count starts
 * again, so one good or bad attempt never flips it back.
 *
 * Repeats of a case do not count: you already know the answer.
 */

import type { TrainerAttempt, TrainerType } from "../../types/trainer";
import { canMix } from "./mixed";
import { countsAsPass, type PassMark } from "./passMark";
import type { TrainMode } from "./planning";

export const WINDOW = 10;
export const PASSES_UP = 8;
export const MISSES_DOWN = 6;

export interface Step {
  /** Optimal length; null: mixed. */
  length: number | null;
  /** Seconds to plan, 0: no limit. */
  limit: number;
}
export interface AutoStep extends Step {
  /** Attempts after this moment (Date.now()) count towards the next change. */
  since: number;
}

/** Lengths worth a step of their own: ones that hardly ever come up in a solve are left out. */
const AUTO_RANGE: Partial<Record<TrainerType, { min: number; max: number }>> = {
  cross: { min: 3, max: 7 },
  "cross-pair": { min: 2, max: 7 },
  "cross-pairs": { min: 2, max: 7 },
  xcross: { min: 4, max: 9 },
  xxcross: { min: 4, max: 10 },
};
const LIMITS = [15, 10, 8] as const;

export function stepsFor(type: TrainerType, levels: { min: number; max: number }, mode: TrainMode): Step[] {
  const { min, max } = AUTO_RANGE[type] ?? levels;
  const lengths: Step[] = Array.from({ length: max - min + 1 }, (_, i) => ({ length: min + i, limit: 0 }));
  if (!canMix(type)) return lengths;
  return [...lengths, { length: null, limit: 0 }, ...(mode === "plan" ? LIMITS.map((limit) => ({ length: null, limit })) : [])];
}

/** Where `at` is among the steps (the nearest one, when they are not the same any more). */
export function stepIndex(steps: readonly Step[], at: Step): number {
  const exact = steps.findIndex((s) => s.length === at.length && s.limit === at.limit);
  if (exact >= 0) return exact;
  if (at.length === null) return steps.length - 1;
  const lengths = steps.filter((s) => s.length !== null);
  return at.length < lengths[0].length! ? 0 : lengths.length - 1;
}

/** "5 moves, no limit" */
export function stepText(step: Step, plan: boolean): string {
  const length = step.length === null ? "mixed" : `${step.length} ${step.length === 1 ? "move" : "moves"}`;
  return plan ? `${length}, ${step.limit ? `${step.limit} s to plan` : "no time limit"}` : length;
}

export interface LevelScope {
  type: TrainerType;
  variant: string;
  virtual: boolean;
  trainMode: TrainMode;
}

export function inScope(a: TrainerAttempt, s: LevelScope): boolean {
  return a.type === s.type && (a.slot ?? "") === s.variant && !!a.virtual === s.virtual && (a.trainMode ?? "free") === s.trainMode;
}

/** The passes and misses that count now, oldest first (at most ten). */
export function stepResults(attempts: readonly TrainerAttempt[], scope: LevelScope, at: AutoStep, mark: PassMark): boolean[] {
  return attempts
    .filter((a) => inScope(a, scope) && !a.retry && a.difficulty === "auto" && a.endedAt > at.since && (at.length === null || a.targetLength === at.length))
    .slice(-WINDOW)
    .map((a) => countsAsPass(a, mark));
}

/** +1: the next step, -1: back one, 0: stay. */
export function stepChange(results: readonly boolean[]): 1 | 0 | -1 {
  const passed = results.filter(Boolean).length;
  if (passed >= PASSES_UP) return 1;
  return results.length - passed >= MISSES_DOWN ? -1 : 0;
}
