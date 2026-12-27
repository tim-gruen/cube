/**
 * The one sentence after a missed try: what to do in the next one, and in
 * front of it what keeps happening, where it does. The words are the
 * catalogue's (practice/howTo NEXT); here is only which.
 *
 *   1. a pattern over many F2Ls (f2lPatterns: which slot, which place in the
 *      order …), when it is what went wrong this time;
 *   2. the same miss KEEPS times in the newest LATELY tries of the step;
 *   3. a stop inside a pair: what that pair shows (insideStop), before 2;
 *   4. neither: only what to do about this one.
 *
 * Nothing after a passed try.
 *
 * Pure.
 */

import type { TrainerAttempt } from "../../types/trainer";
import { type Habit, type HabitKind, type Statement, setResult } from "../f2lPatterns/patterns";
import { type F2lRow, rawOfAttempt, rowOf } from "../f2lPatterns/rows";
import { NEXT, instruction } from "../practice/howTo";
import type { InsideStop } from "./insideStop";
import type { Verdict } from "./judge";
import { type Step, stepOf } from "./steps";
import { worstInside, worstLost } from "./words";

export const LATELY = 10;
export const KEEPS = 3;

export type Miss = Exclude<keyof typeof NEXT, HabitKind>;

/** What a try was missed for; null: passed. */
export function missOf(v: Verdict, step: Step): Miss | null {
  switch (v.why) {
    case "stop":
      return step === "two" ? "change" : "stop";
    case "lost":
      return worstLost(v)!.kind === "wrong" ? "wrong" : "lost";
    case "inside":
      return worstInside(v)!.before ? "peek" : "inside";
    default:
      return v.why;
  }
}

/**
 * The try as the patterns read it. Without a beat its own turn is the beat,
 * and a pause that is free there is no stop: only the pair it was missed at
 * counts as late.
 */
export function rowOfTry(a: TrainerAttempt, v: Verdict, turnMs: number, known?: ReadonlySet<string>): F2lRow | null {
  const free = stepOf(a) !== "beat";
  const raw = rawOfAttempt(free ? { ...a, pace: 60_000 / turnMs } : a);
  const row = raw && rowOf(raw, known);
  if (!row || !free) return row;
  const late = new Set([...v.gaps.filter((g) => g.stop).map((g) => g.pair), ...v.asked.map((x) => x.pair)]);
  return { ...row, pairs: row.pairs.map((p) => ({ ...p, stop: late.has(p.n) })) };
}

const habitText = (h: Habit): string | null => {
  // as at the start of the F2L: "back left" may be somewhere else by now
  if (h.kind === "slot") return h.atStart ? null : NEXT.slot(h.slot!);
  return h.kind === "order" ? NEXT.order(h.order!) : NEXT[h.kind];
};

export interface NextInput {
  verdict: Verdict;
  step: Step;
  /** This one as `rowOfTry`; null: not readable. */
  row: F2lRow | null;
  /** What the patterns say, dearest first; none while they are being read. */
  statements: readonly Statement[];
  /** Of the newest tries of this step, newest first, this one among them. */
  misses: readonly (string | null | undefined)[];
  /** Of a stop inside a pair: what answers that one. */
  inside?: InsideStop | null;
}
/** "See it without the stops" shows when the eyes go on to the next pair: the answer to a wait for it, to nothing else. */
export const showsHow = (miss: Miss | null): boolean => miss === "stop" || miss === "change" || miss === "asked" || miss === "next" || miss === "peek";

export function nextText({ verdict, step, row, statements, misses, inside = null }: NextInput): string | null {
  const miss = missOf(verdict, step);
  if (!miss) return null;
  // a pattern says which pairs come late: it answers a stop, not a pair put in wrong
  if (row && (miss === "stop" || miss === "change" || miss === "asked"))
    for (const s of statements) {
      if (s.type !== "habit") continue;
      const { good, n } = setResult({ habit: s.habit }, [row]);
      const text = good < n ? habitText(s.habit) : null;
      if (text) return text;
    }
  if (miss === "inside" && inside?.why) return inside.next;
  const keeps = misses.slice(0, LATELY).filter((m) => m === miss).length >= KEEPS;
  return keeps ? NEXT[miss] : instruction(NEXT[miss]);
}
