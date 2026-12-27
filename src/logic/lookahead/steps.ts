/**
 * The three steps of the lookahead drill, in the order a coach takes them
 * (docs/coach/06-coaching-evidence.md, 1; Zemdegs' framework):
 *
 *   find   no beat, no clock: find the next pair before the first turn of the
 *          current one, then turn with the eyes on it
 *   two    look as long as you like, two pairs without a stop, look again
 *   beat   one turn a beat, the beat follows the solver (pace.ts)
 *
 * Moving is looked at after a set, never after one try. A day counts by its
 * newest TRIES tries of the step:
 *
 *   up     GOOD of them passed, on two days, with no poor day in between
 *   down   under half passed. The beat already comes down by itself when it
 *          is missed, and passes about seven in ten by design, so one poor
 *          day there is chance (about 6 in 100): it takes two in a row.
 *
 * Tries count from when the step was begun, so choosing one by hand starts
 * afresh. The numbers are rules of thumb; steps.test.ts has what they do to
 * solvers of known skill.
 *
 * Pure.
 */

import type { TrainerAttempt } from "../../types/trainer";
import { dayOf } from "../coach/goal";
import type { PracticeRef } from "../practice/howTo";

export const STEPS = ["find", "two", "beat"] as const;
export type Step = (typeof STEPS)[number];
export const STEP_NAME: Record<Step, string> = { find: "Find first", two: "Two in one go", beat: "To the beat" };
/** The entry of the catalogue that says how a step is done. */
export const STEP_HOW: Record<Step, PracticeRef> = { find: { id: "find-first" }, two: { id: "two-in-one" }, beat: { id: "f2l-pauses" } };

/** An older try has no step: there was only the beat. */
export const stepOf = (a: Pick<TrainerAttempt, "step">): Step => a.step ?? "beat";

/** A set of the first two steps, and what a day is judged by. */
export const TRIES = 8;
export const GOOD = 6;
const POOR = TRIES / 2;

/** So many missed in a row: the set stops there, instead of going on ever slower (docs/coach/11-critique.md, "Dose"). */
export const STOP_AFTER = 4;
/** The newest tries of this sitting, all missed. */
export const lostBadly = (tries: readonly { passed: boolean }[]): boolean => tries.length >= STOP_AFTER && tries.slice(-STOP_AFTER).every((t) => !t.passed);
/** What is easier; null: nothing is. */
export const easier = (step: Step): Step | null => STEPS[STEPS.indexOf(step) - 1] ?? null;

export interface Move {
  step: Step;
  why: "up" | "down" | null;
  /** The newest day was a good one, the first of the two. */
  first: boolean;
}
/** `tries`: of this step, since it was begun, any order. Call it when a set is over. */
export function nextStep(step: Step, tries: readonly { at: number; passed: boolean }[]): Move {
  const days = new Map<string, boolean[]>();
  for (const t of [...tries].sort((a, b) => b.at - a.at)) {
    const d = dayOf(t.at);
    days.set(d, [...(days.get(d) ?? []), t.passed]);
  }
  // the newest day first
  const passed = [...days.values()].filter((d) => d.length >= TRIES).map((d) => d.slice(0, TRIES).filter(Boolean).length);
  const i = STEPS.indexOf(step);
  const stay: Move = { step, why: null, first: false };
  // the day this set was done on: a day before it has been looked at already
  if (!passed.length || ([...days.values()][0]?.length ?? 0) < TRIES) return stay;
  if (passed[0] < POOR) return i > 0 && (step !== "beat" || (passed.length > 1 && passed[1] < POOR)) ? { step: STEPS[i - 1], why: "down", first: false } : stay;
  if (passed[0] < GOOD || i === STEPS.length - 1) return stay;
  for (const n of passed.slice(1)) {
    if (n < POOR) break;
    if (n >= GOOD) return { step: STEPS[i + 1], why: "up", first: false };
  }
  return { ...stay, first: true };
}
