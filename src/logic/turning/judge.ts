/**
 * One repetition, and a set of them.
 *
 * The drill has three parts, in the order turning is usually taught (slow and
 * even, faster only while it stays even, then where it is needed):
 *
 *   slow     every turn as long as the next, at any speed
 *   faster   in steps down to the user's OWN usual speed for these turns, never
 *            to somebody else's: two good ones in a row, a step on; two bad
 *            ones, a step back
 *   inside   the same turns in an algorithm that has them
 *
 * What is said after a set is one thing, the first of: wrong turns, turns that
 * go too far, the same turn late again and again, uneven in no fixed place,
 * fine. The limits are rules of thumb.
 *
 * Pure.
 */

import type { FingerKind } from "./fingers";
import type { Rep } from "./reps";

export type Part = "slow" | "faster" | "inside";
export const COUNT: Record<Part, number> = { slow: 10, faster: 15, inside: 5 };
export const TRIES = COUNT.slow + COUNT.faster + COUNT.inside;
/** Which part try n (from 0) belongs to; without an algorithm that has the turns the second part is longer. */
export const partAt = (n: number, inside: boolean): Part => (n < COUNT.slow ? "slow" : n < COUNT.slow + COUNT.faster || !inside ? "faster" : "inside");
/** The first try of the part try n belongs to. */
export const startOf = (part: Part): number => (part === "slow" ? 0 : part === "faster" ? COUNT.slow : COUNT.slow + COUNT.faster);

/** Times the user's own usual time, step by step. */
export const STEPS = [1.8, 1.4, 1.2, 1.05] as const;
/** In an algorithm, from one turn to the next: a little more room. */
const INSIDE = 1.2;
/** A turn that takes this many times as long as the others is late. */
export const LATE = 1.6;
/** …and this much longer: at full speed a few hundredths are nobody's fault. */
export const LATE_MS = 60;
/** A half turn takes about this many turns' time when turned slowly. */
const HALF = 1.6;

export interface Judged {
  passed: boolean;
  /** The turn that was waited for; null: none stands out. */
  late: number | null;
  /** The half turn that was two turns, not one movement; null: none. */
  split: number | null;
}

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
};
export const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** What each turn after the first should take beside the others of this repetition, in ms. */
export function shouldTake(rep: Pick<Rep, "gaps">, tokens: readonly string[], part: Part, even: readonly number[]): number[] {
  // slowly, a half turn may take one beat or most of two: it says nothing against the turns beside it
  const slow = part === "slow";
  const units = rep.gaps.map((g, i) => (slow ? g : g / even[i]));
  // two gaps: the shorter is the measure, or a late turn would hide in the middle of both
  const unit = units.length === 2 ? Math.min(...units) : median(units);
  return rep.gaps.map((_, i) => unit * (slow ? (tokens[i + 1]?.endsWith("2") ? HALF : 1) : even[i]));
}

/**
 * The half turns that were two turns: from quarter to quarter, and how much of
 * it was waiting. By turn. Slowly, R2 and L2 are left out: the wrist goes all
 * the way round, and slowly that takes its time without being two turns.
 */
export function splitAt(inner: Rep["inner"], tokens: readonly string[], part: Part, step: number, sweep: number | null): ({ inner: number; wait: number } | null)[] {
  if (sweep === null) return [];
  const slack = part === "slow" ? 2 : part === "inside" ? INSIDE : STEPS[step];
  return inner.map((x, i) => (x !== null && !(part === "slow" && "RL".includes(tokens[i][0])) && x > sweep * slack && x - sweep > LATE_MS ? { inner: x, wait: x - sweep } : null));
}

/**
 * `even`: what each gap takes the user where nothing is wrong (turnSpeed.evenGaps).
 * `step`: the pace asked for in "faster". `sweep`: the half turn it is about has
 * to be one movement: its second quarter within this time, ms.
 */
export function judgeRep(rep: Rep, tokens: readonly string[], part: Part, even: readonly number[], step = 0, sweep: number | null = null): Judged {
  if (rep.slip !== null) return { passed: false, late: null, split: null };
  const should = shouldTake(rep, tokens, part, even);
  const ratios = rep.gaps.map((g, i) => g / should[i]);
  const worst = ratios.indexOf(Math.max(...ratios));
  const late = ratios[worst] > LATE && rep.gaps[worst] - should[worst] > LATE_MS ? worst + 1 : null;
  const total = sum(rep.gaps);
  const inTime = part === "slow" || total <= sum(even) * (part === "inside" ? INSIDE : STEPS[step]);
  const two = splitAt(rep.inner, tokens, part, step, sweep).findIndex((x) => x !== null);
  const split = two < 0 ? null : two;
  return { passed: late === null && rep.over === null && inTime && split === null, late, split };
}

/** The step after these results of the part, oldest first. */
export function stepAfter(passed: readonly boolean[]): number {
  let step = 0;
  let run = 0;
  for (const p of passed) {
    run = p ? Math.max(run, 0) + 1 : Math.min(run, 0) - 1;
    if (Math.abs(run) < 2) continue;
    step = Math.max(0, Math.min(STEPS.length - 1, step + Math.sign(run)));
    run = 0;
  }
  return step;
}

export interface SetSays {
  what: "slips" | "over" | "late" | "sweep" | "uneven" | "slow" | "good";
  /** What happened, then what to do. */
  text: string;
  turn: number | null;
}

const often = (xs: readonly (number | null)[]): { turn: number; n: number } | null => {
  const by = new Map<number, number>();
  for (const x of xs) if (x !== null) by.set(x, (by.get(x) ?? 0) + 1);
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  return top ? { turn: top[0], n: top[1] } : null;
};
const LATE_FIX: Record<FingerKind, string> = {
  double: "Get the fingers in place for it while the turn before is still going on.",
  back: "Send the finger to the back while the turn before is still going on.",
  bottom: "Leave the ring finger at the bottom all the time.",
  front: "Leave the index finger on the top edge, so that it only has to pull.",
  hands: "Get the other hand ready while this one is still turning.",
  trigger: "Which hand lets go before it? Try it with another finger, or with the hand turned further at the start.",
};

/** One thing about a set. `kindAt`: what kind of fingertrick a turn of the sequence is. */
export function saySet(reps: readonly { rep: Rep; judged: Judged }[], tokens: readonly string[], kindAt: (turn: number) => FingerKind): SetSays {
  const n = reps.length;
  const third = Math.max(3, Math.ceil(n * 0.3));
  const slips = often(reps.map((r) => r.rep.slip));
  const allSlips = reps.filter((r) => r.rep.slip !== null).length;
  if (slips && allSlips >= third)
    return { what: "slips", turn: slips.turn, text: slips.n * 2 > allSlips ? `A wrong turn in ${allSlips} of ${n}, mostly where ${tokens[slips.turn]} is due. Go slower than you think you need to.` : `A wrong turn in ${allSlips} of ${n}. Go slower than you think you need to.` };
  const over = often(reps.map((r) => r.rep.over));
  if (over && over.n >= third) return { what: "over", turn: over.turn, text: `${tokens[over.turn]} went too far and came back in ${over.n} of ${n}. Push with less force and stop the finger at the corner.` };
  const two = often(reps.map((r) => r.judged.split));
  if (two && two.n >= third) return { what: "sweep", turn: two.turn, text: `${tokens[two.turn]} was two turns in ${two.n} of ${n}. Do it as one ${"RL".includes(tokens[two.turn][0]) ? "turn of the wrist" : "sweep"}, also when the rest is slow.` };
  const late = often(reps.map((r) => r.judged.late));
  const uneven = reps.filter((r) => r.judged.late !== null).length;
  // of two turns after the first one is always the later one: more often than hands are uneven by themselves
  if (late && late.n >= Math.max(4, Math.ceil(n * 0.4)) && late.n >= uneven * 0.75) {
    const end = late.turn === tokens.length - 1;
    return { what: "late", turn: late.turn, text: `You wait before ${tokens[late.turn]} in ${late.n} of ${n}. ${end && kindAt(late.turn) === "trigger" ? "Go through to the last turn, it is part of it." : LATE_FIX[kindAt(late.turn)]}` };
  }
  if (uneven >= third) return { what: "uneven", turn: null, text: `Uneven in ${uneven} of ${n}, but not clearly at one turn. Halve the speed until every turn is as long as the next.` };
  const evenOnes = reps.filter((r) => r.rep.slip === null && r.rep.over === null && r.judged.late === null && r.judged.split === null);
  const slower = evenOnes.filter((r) => !r.judged.passed).length;
  if (slower * 2 > n) return { what: "slow", turn: null, text: "Even, but not at full speed yet. That is the right order: even first, then fast." };
  return { what: "good", turn: null, text: `Even in ${evenOnes.length} of ${n}.${evenOnes.length * 2 < n ? " Go slower until most of them are." : ""}` };
}
