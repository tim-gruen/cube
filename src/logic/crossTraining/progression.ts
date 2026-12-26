/**
 * "Adapts to you": the level follows the pass mark, up and down.
 *
 * Counted over the last ten attempts at the present level: eight passes and
 * the next one is a move longer, six misses and it is a move shorter. In
 * between is where practice works best, so the level stays. Both are decided
 * as soon as they are certain (six misses out of seven is enough). After a
 * change the count starts again, so one good or bad attempt never flips it
 * back.
 *
 * Repeats of a case do not count: you already know the answer.
 */

import type { TrainerAttempt, TrainerType } from "../../types/trainer";
import { countsAsPass, type PassMark } from "./passMark";

export const WINDOW = 10;
export const PASSES_UP = 8;
export const MISSES_DOWN = 6;

export interface AutoLevel {
  level: number;
  /** Attempts after this moment (Date.now()) count towards the next change. */
  since: number;
}

/** Where the level may go by itself: lengths that hardly ever come up in a solve are left out. */
const AUTO_RANGE: Partial<Record<TrainerType, { min: number; max: number }>> = {
  cross: { min: 3, max: 7 },
  xcross: { min: 4, max: 9 },
  xxcross: { min: 4, max: 10 },
};
export const autoRange = (type: TrainerType, levels: { min: number; max: number }) => AUTO_RANGE[type] ?? { min: levels.min, max: levels.max };
export const clampLevel = (n: number, r: { min: number; max: number }) => Math.min(r.max, Math.max(r.min, n));

export interface LevelScope {
  type: TrainerType;
  variant: string;
  virtual: boolean;
  trainMode: "plan" | "free";
}

export function inScope(a: TrainerAttempt, s: LevelScope): boolean {
  return a.type === s.type && (a.slot ?? "") === s.variant && !!a.virtual === s.virtual && (a.trainMode ?? "free") === s.trainMode && !a.retry;
}

/** The passes and misses that count now, oldest first (at most ten). */
export function levelResults(attempts: readonly TrainerAttempt[], scope: LevelScope, at: AutoLevel, mark: PassMark): boolean[] {
  return attempts
    .filter((a) => inScope(a, scope) && a.targetLength === at.level && a.endedAt > at.since)
    .slice(-WINDOW)
    .map((a) => countsAsPass(a, mark));
}

/** The level for the next case (the same one while the results don't say otherwise). */
export function nextLevel(results: readonly boolean[], level: number, range: { min: number; max: number }): number {
  const passed = results.filter(Boolean).length;
  if (passed >= PASSES_UP) return clampLevel(level + 1, range);
  if (results.length - passed >= MISSES_DOWN) return clampLevel(level - 1, range);
  return level;
}
