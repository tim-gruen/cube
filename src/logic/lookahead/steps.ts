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
 * Where the next pair was shown (shown.ts) a good day also had it, HAD of the
 * times: a try is passed with it had two times in three (shown.ts
 * `withNext`), and two in one go is just the having. It is that high because a pair searched for
 * again in a free pause counts as had. Whoever does not show is judged by the
 * passing alone.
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
/** Of the pairs shown, so many had; and how many answers it takes to say so. */
export const HAD = 0.8;
const HAD_MIN = 8;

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
  /** Passed often enough for a good day, but the pairs shown were not had. */
  notHad?: boolean;
}
export interface DayTry {
  at: number;
  passed: boolean;
  /** The pairs shown in it (shown.ts). */
  had?: { had: number; n: number };
}
/** Whether the pairs shown in these tries were had; nothing or little shown: nothing against it. */
export function hadEnough(tries: readonly Pick<DayTry, "had">[]): boolean {
  const [had, n] = tries.reduce(([h, m], t) => [h + (t.had?.had ?? 0), m + (t.had?.n ?? 0)], [0, 0]);
  return n < HAD_MIN || had / n >= HAD;
}
/** `tries`: of this step, since it was begun, any order. Call it when a set is over. */
export function nextStep(step: Step, tries: readonly DayTry[]): Move {
  const days = new Map<string, DayTry[]>();
  for (const t of [...tries].sort((a, b) => b.at - a.at)) {
    const d = dayOf(t.at);
    days.set(d, [...(days.get(d) ?? []), t]);
  }
  // the newest day first
  const full = [...days.values()].filter((d) => d.length >= TRIES).map((d) => d.slice(0, TRIES));
  const passed = full.map((d) => d.filter((t) => t.passed).length);
  const good = (k: number) => passed[k] >= GOOD && hadEnough(full[k]);
  const i = STEPS.indexOf(step);
  const stay: Move = { step, why: null, first: false };
  // the day this set was done on: a day before it has been looked at already
  if (!passed.length || ([...days.values()][0]?.length ?? 0) < TRIES) return stay;
  if (passed[0] < POOR) return i > 0 && (step !== "beat" || (passed.length > 1 && passed[1] < POOR)) ? { step: STEPS[i - 1], why: "down", first: false } : stay;
  if (passed[0] < GOOD || i === STEPS.length - 1) return stay;
  if (!good(0)) return { ...stay, notHad: true };
  for (let k = 1; k < passed.length; k++) {
    if (passed[k] < POOR) break;
    if (good(k)) return { step: STEPS[i + 1], why: "up", first: false };
  }
  return { ...stay, first: true };
}
