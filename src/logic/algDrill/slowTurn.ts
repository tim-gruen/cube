/**
 * The turn an algorithm is slow at, over several tries without a mistake. The
 * hands cannot tell while they turn; the time of every turn does.
 *
 * Measured by the user's own turns in the same algorithm: the usual time of
 * each written move against the usual time of all of them. A half turn may
 * take longer. One long gap in one try is nothing; it has to be slow in most.
 * The numbers are rules of thumb.
 *
 * Why it is slow the turns do not say: a hand that lets go, a finger that
 * turns twice, a turn one has to think of.
 *
 * Pure.
 */

import { type Part, type TurnTrace, isRealPart, partAround } from "./turns";
import type { WeakTurn } from "./weakTurn";

export const MIN_EVEN = 5;
const RECENT = 12;
/** This much longer than the usual turn, and at least so many ms: a stop. */
const TIMES = 1.6;
const MORE_MS = 90;
/** A half turn is allowed this much more. */
const HALF = 1.3;
/** In at least this share of the tries. */
const SHARE = 0.6;

export type SlowTurn =
  | { state: "few"; have: number; need: number }
  /** `gaps`: the usual time of each written move; `at` the one that is slow, by `overMs` over an even turn. */
  | { state: "slow"; at: number; gaps: number[]; usualMs: number; overMs: number; tries: number }
  | { state: "even"; gaps: number[]; usualMs: number; tries: number };

const median = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;

/** `traces` oldest first; `tokens`: the algorithm as written now. */
export function slowTurn(traces: readonly TurnTrace[], tokens: readonly string[]): SlowTurn {
  const seen = traces.flatMap((t) => (t.of === tokens.length && t.gaps?.length === tokens.length ? [t.gaps] : [])).slice(-RECENT);
  if (seen.length < MIN_EVEN) return { state: "few", have: seen.length, need: MIN_EVEN };
  const gaps = tokens.map((_, i) => median(seen.map((g) => g[i])));
  const timed = gaps.filter((g) => g > 0);
  const usualMs = median(timed);
  const allowed = (i: number, usual: number) => usual * (tokens[i].includes("2") ? HALF : 1);
  const over = (g: number, i: number, usual: number) => g >= Math.max(allowed(i, usual) * TIMES, allowed(i, usual) + MORE_MS);
  const slow = gaps
    .map((g, i) => ({ i, g }))
    .filter(({ g, i }) => over(g, i, usualMs) && seen.filter((s) => over(s[i], i, median(s.filter((x) => x > 0)))).length >= seen.length * SHARE)
    .sort((a, b) => b.g - allowed(b.i, usualMs) - (a.g - allowed(a.i, usualMs)))[0];
  return slow ? { state: "slow", at: slow.i, gaps, usualMs, overMs: slow.g - allowed(slow.i, usualMs), tries: seen.length } : { state: "even", gaps, usualMs, tries: seen.length };
}

/** What goes wrong comes before what is slow; a stop is seen better in the line. */
export const saysWrong = (weak: WeakTurn, slow: SlowTurn): boolean => weak.state === "slip" || weak.state === "spread" || (weak.state === "stall" && slow.state !== "slow");

/** The turns worth practising alone: around the one it breaks at, else around the slow one. Null: none, or nearly the whole algorithm. `weak` null: not known yet. */
export function toPractise(tokens: readonly string[], weak: WeakTurn | null, slow: SlowTurn): { part: Part; at: number } | null {
  if (!weak) return null;
  const at = saysWrong(weak, slow) ? ("at" in weak ? weak.at : null) : slow.state === "slow" ? slow.at : null;
  if (at === null) return null;
  const part = partAround(tokens, at);
  return isRealPart(tokens, part) ? { part, at } : null;
}
