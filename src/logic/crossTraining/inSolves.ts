/**
 * Does it help where it counts? The exercises from the cross to the first pair
 * train one thing: no stop after the cross. So the wait there is held against
 * the solves of the weeks before they were begun, by the same rule as the
 * lookahead drill's (logic/lookahead/check, coach/stats `clearly`).
 *
 * A wait can also go because the cross got slower: then nothing is won. So
 * the cross and the first pair together are compared as well, and only that
 * getting faster is called faster.
 *
 * What else changed in those weeks nobody can take out: "since", never
 * "because".
 *
 * Pure.
 */

import type { TrainerAttempt, TrainerType } from "../../types/trainer";
import type { CoachRow } from "../coach/types";
import { clearly, compare } from "../coach/stats";

/** The exercises that are about what comes after the cross. */
export const AFTER_CROSS: readonly TrainerType[] = ["cross-corner", "cross-edge", "cross-pair", "cross-pairs"];

const DAY = 86_400_000;
export const MIN_SOLVES = 30;
/** Newer ones are another solver than the one of the first days. */
const NEWEST = 120;
const WEEKS = 8;
export const DAYS = 14;
/** So long without a try, and it was begun anew. */
const BREAK_DAYS = 28;
/** Fewer tries than this are no practising: a rule of thumb. */
export const MIN_TRIES = 30;
/** ms: less is no difference to speak of. */
const MATTERS = { wait: 100, both: 150 };

/** Since when these exercises are practised, `attempts` oldest first. Null: hardly, or no longer. */
export function practisedSince(attempts: readonly Pick<TrainerAttempt, "type" | "endedAt">[], now: number): number | null {
  const at = attempts.filter((a) => AFTER_CROSS.includes(a.type)).map((a) => a.endedAt).sort((a, b) => a - b);
  if (!at.length || now - at.at(-1)! > BREAK_DAYS * DAY) return null;
  let i = at.length - 1;
  while (i > 0 && at[i] - at[i - 1] <= BREAK_DAYS * DAY) i--;
  return at.length - i >= MIN_TRIES && now - at[i] >= DAYS * DAY ? at[i] : null;
}

export interface AfterCross {
  /** ms after the cross; and the cross with its first pair. Before and since. */
  wait: { before: number; since: number; shorter: boolean };
  both: { before: number; since: number };
  solves: { before: number; since: number };
  verdict: "faster" | "waits" | "slower" | "longer" | "none";
}

/** Null: too little for a word. */
export function afterCross(rows: readonly CoachRow[], began: number, now: number): AfterCross | null {
  if (now - began < DAYS * DAY) return null;
  // Only first pairs that say something about the wait: no xcross, no mistake in it.
  const fair = rows.filter((r) => r.pairs[0]?.ok);
  const before = fair.filter((r) => r.at < began && r.at >= began - WEEKS * 7 * DAY);
  const since = fair.filter((r) => r.at >= began).sort((a, b) => b.at - a.at).slice(0, NEWEST);
  if (before.length < MIN_SOLVES || since.length < MIN_SOLVES) return null;
  const judge = (of: (r: CoachRow) => number, matters: number) => {
    const c = compare(before.map(of), since.map(of));
    return { before: c.before, since: c.after, way: Math.abs(c.after - c.before) >= matters ? clearly(c.change) : null };
  };
  const wait = judge((r) => r.pairs[0].look, MATTERS.wait);
  const both = judge((r) => r.parts.cross + r.wrongIn.cross + r.pairs[0].look + r.pairs[0].pause + r.pairs[0].turn, MATTERS.both);
  return {
    wait: { before: wait.before, since: wait.since, shorter: wait.way === "better" },
    both: { before: both.before, since: both.since },
    solves: { before: before.length, since: since.length },
    verdict: both.way === "better" ? "faster" : both.way === "worse" ? "slower" : wait.way === "better" ? "waits" : wait.way === "worse" ? "longer" : "none",
  };
}

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)}\u00a0s`;
export function afterCrossText({ wait, both, solves, verdict }: AfterCross): { line: string; counts: string } {
  const now = { wait: `${s1(wait.since)}, before ${s1(wait.before)}`, both: `${s1(both.since)}, before ${s1(both.before)}` };
  const line = {
    faster: wait.shorter
      ? `Since you practise this, you wait less after the cross in solves: ${now.wait}. The cross and first pair together are faster as well: ${now.both}.`
      : `Since you practise this, your cross and first pair are faster in solves: ${now.both}. No clear change in the wait between them.`,
    waits: `Since you practise this, you wait less after the cross in solves: ${now.wait}. The cross and first pair together are not clearly faster yet.`,
    slower: `Since you practise this, your cross and first pair got slower in solves: ${now.both}. Turn slowly only here, not when the clock runs.`,
    longer: `Since you practise this, you wait longer after the cross in solves: ${now.wait}.`,
    none: `No clear change in your solves since you practise this: you wait ${s1(wait.since)} after the cross, before ${s1(wait.before)}.`,
  }[verdict];
  return { line, counts: `Waiting after the cross ${s1(wait.before)} before, ${s1(wait.since)} since. Cross and first pair ${s1(both.before)} before, ${s1(both.since)} since. ${solves.before} and ${solves.since} solves.` };
}
