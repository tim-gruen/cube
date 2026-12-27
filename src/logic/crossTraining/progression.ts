/**
 * "Adapts to you": one ladder of steps that follows the pass mark, up and down.
 *
 * First longer crosses, with all the time you like to plan. Then mixed ones,
 * like real solves. Then the same with a limit: 15, 10, 8 s, and 30, 20, 15
 * where pairs are planned as well (planning well comes before planning fast;
 * docs/coach/01-research.md, 2.2 A). Free mode has no clock and stops at mixed.
 *
 * Length comes first and quickly: a 3-move cross comes up in one scramble of a
 * hundred, so nobody stays on short ones for longer than it takes. 7 is a
 * step of its own: 18 of 100 crosses are that long, and long but forgiving
 * (docs/coach/17-cross-theory.md, 2). Then come the mixed ones.
 *
 * Counted over the last ten attempts on the present step: seven passes and the
 * next step comes, six misses and it goes back one. In between is where
 * practice works best, so it stays. Both are decided as soon as they are
 * certain (six misses out of seven is enough). After a change the count starts
 * again, so one good or bad attempt never flips it back.
 *
 * Following a piece (follow.ts) has few lengths and no clock: 3 moves, 5, then
 * mixed. The way on from there is the next step of the climb (climb.ts).
 *
 * Repeats of a case do not count: you already know the answer.
 */

import type { TrainerAttempt, TrainerType } from "../../types/trainer";
import { follows } from "./follow";
import { type DrillHelp, isDrill } from "./ideaText";
import { canMix } from "./mixed";
import { countsAsPass, misses, type PassMark } from "./passMark";
import { heldUpByHands } from "./stops";
import type { TrainMode } from "./planning";

export const WINDOW = 10;
export const PASSES_UP = 7;
export const MISSES_DOWN = 6;

export interface Step {
  /** Optimal length; null: mixed. */
  length: number | null;
  /** Seconds to plan, 0: no limit. */
  limit: number;
  /** The crosses with one idea (ideaDrill): how much is said before the first turn. */
  help?: DrillHelp;
}
export interface AutoStep extends Step {
  /** Attempts after this moment (Date.now()) count towards the next change. */
  since: number;
}

/** Lengths worth a step of their own: ones that hardly ever come up in a solve are left out. */
const AUTO_RANGE: Partial<Record<TrainerType, { min: number; max: number }>> = {
  cross: { min: 3, max: 7 },
  "cross-pair": { min: 3, max: 6 },
  "cross-pairs": { min: 2, max: 6 },
  xcross: { min: 4, max: 9 },
  xxcross: { min: 4, max: 10 },
};
/** Where to begin when nothing was chosen yet. */
export const AUTO_START: Partial<Record<TrainerType, number>> = { "cross-pair": 4, "cross-pairs": 3 };
const LIMITS = [15, 10, 8] as const;
const PAIR_LIMITS = [30, 20, 15] as const;
const FOLLOW_LENGTHS = [3, 5] as const;

export function stepsFor(type: TrainerType, levels: { min: number; max: number }, mode: TrainMode): Step[] {
  if (isDrill(type)) return [{ length: 6, limit: 0, help: "named" }, { length: 6, limit: 0, help: "told" }, { length: null, limit: 0, help: "none" }];
  if (follows(type)) return [...FOLLOW_LENGTHS, null].map((length) => ({ length, limit: 0 }));
  const { min, max } = AUTO_RANGE[type] ?? levels;
  const lengths: Step[] = Array.from({ length: max - min + 1 }, (_, i) => ({ length: min + i, limit: 0 }));
  if (!canMix(type)) return lengths;
  return [...lengths, { length: null, limit: 0 }, ...(mode === "plan" ? (type === "cross-pair" || type === "cross-pairs" ? PAIR_LIMITS : LIMITS).map((limit) => ({ length: null, limit })) : [])];
}

/** Where `at` is among the steps (the nearest one, when they are not the same any more). */
export function stepIndex(steps: readonly Step[], at: Step): number {
  const exact = steps.findIndex((s) => s.length === at.length && s.limit === at.limit && s.help === at.help);
  if (exact >= 0) return exact;
  if (at.length === null) return steps.length - 1;
  // The next longer one; longer than all of them: the mixed ones.
  const longer = steps.findIndex((s) => s.length === null || s.length >= at.length!);
  return longer < 0 ? steps.length - 1 : longer;
}

/** What is said on going from one step to another. */
export function changeText(from: Step, to: Step, results: readonly boolean[]): string {
  const passed = `${results.filter(Boolean).length} of ${results.length}`;
  if (to.help) return `${passed}. ${to.help === "named" ? "The edge is named again" : to.help === "none" ? "Now crosses of all kinds, and nothing is said" : from.help === "named" ? "Now without the name" : "Back to crosses where you know it is in there"}.`;
  const longer = from.length !== null && to.length !== null ? to.length - from.length : 0;
  if (longer > 0) return `${passed}. Now with ${longer === 1 ? "one more turn" : `${longer} more turns`}.`;
  if (longer < 0) return `${passed}. Now with ${longer === -1 ? "one turn" : `${-longer} turns`} less.`;
  if (to.length === null && from.length !== null) return `${passed}. Now mixed, like real solves.`;
  if (from.length === null && to.length !== null) return `${passed}. Back to crosses of ${to.length} turns.`;
  return `${passed}. Now ${to.limit ? `with ${to.limit} s to plan` : "without a time limit"}.`;
}

/** "5 moves, no limit" */
export function stepText(step: Step, plan: boolean): string {
  if (step.help) return { named: "6 turns, the edge named", told: "6 turns, nothing named", none: "6 and 7 turns, all kinds" }[step.help];
  const length = step.length === null ? "mixed" : `${step.length} ${step.length === 1 ? "turn" : "turns"}`;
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

/** Whether a try counts as passed for the steps: also one that was planned and only stopped by the hands, so that nobody is kept on short crosses by their fingers. */
export function stepPass(attempts: readonly TrainerAttempt[], mark: PassMark): (a: TrainerAttempt) => boolean {
  const held = heldUpByHands(attempts, mark.maxPauseMs);
  return (a) => countsAsPass(a, mark) || (held.has(a.id) && misses(a, mark).every((m) => m === "pause"));
}

/** The passes and misses that count now, oldest first (at most ten). */
export function stepResults(attempts: readonly TrainerAttempt[], scope: LevelScope, at: AutoStep, mark: PassMark): boolean[] {
  const passed = stepPass(attempts.filter((a) => inScope(a, scope) && a.endedAt > at.since), mark);
  return attempts
    .filter((a) => inScope(a, scope) && !a.retry && a.difficulty === "auto" && a.endedAt > at.since && (at.length === null || a.targetLength === at.length))
    .slice(-WINDOW)
    .map(passed);
}

/** +1: the next step, -1: back one, 0: stay. Back only on a miss: old tries on the lowest step, from before there was one below it, are no reason to leave it right after a pass. */
export function stepChange(results: readonly boolean[]): 1 | 0 | -1 {
  const passed = results.filter(Boolean).length;
  if (passed >= PASSES_UP) return 1;
  return results.at(-1) === false && results.length - passed >= MISSES_DOWN ? -1 : 0;
}
