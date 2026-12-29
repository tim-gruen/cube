/**
 * The turn an algorithm usually breaks at, over many tries.
 *
 * One slip says nothing, and slips spread over the whole algorithm say
 * something else (too fast, or not known well) than slips at one place. So a
 * turn is only named when at least MIN_TRIES were seen and most of what went
 * wrong went wrong there. With fewer, only what cannot be chance: three slips at
 * one place, in at least half of the tries (a case is rare in solves, and one
 * turn remembered wrongly goes wrong each time). Tries from before places were kept do not count
 * towards that, and neither do those of an algorithm that has changed since.
 *
 * The numbers are rules of thumb: with 14 places, three slips at one of them
 * and at most as many elsewhere is hardly chance.
 *
 * Pure.
 */

import { slipWords } from "../insights/slipWords";
import type { TurnTrace } from "./turns";

export const MIN_TRIES = 8;
/** Older tries say how it was, not how it is. */
export const RECENT_TRIES = 30;
const MIN_SLIPS = 3;
const SLIP_SHARE = 0.5;
const MIN_STALLS = 4;
const STALL_SHARE = 0.4;

export type WeakTurn =
  | { state: "few"; have: number; need: number }
  /** Goes wrong, or stops, at one turn. */
  | { state: "slip" | "stall"; at: number; times: number; /** Slips (stops) at any turn. */ all: number; tries: number; /** Slips of solves: what was turned there most often. */ wrong?: TurnTrace["wrong"] }
  /** Goes wrong often enough, but nowhere in particular. */
  | { state: "spread"; times: number; tries: number }
  | { state: "clear"; tries: number };

function most(places: readonly number[]): { at: number; times: number } {
  const n = new Map<number, number>();
  for (const p of places) n.set(p, (n.get(p) ?? 0) + 1);
  return [...n].reduce((best, [at, times]) => (times > best.times ? { at, times } : best), { at: -1, times: 0 });
}

/** What was turned more often than not; undefined: now this, now that. */
function mostly(xs: readonly NonNullable<TurnTrace["wrong"]>[]): TurnTrace["wrong"] {
  const same = (x: (typeof xs)[number]) => xs.filter((y) => slipWords(y) === slipWords(x)).length;
  return xs.find((x) => same(x) * 2 > xs.length);
}

/** `traces` oldest first; `of`: how many written moves the algorithm has now. */
export function weakTurn(traces: readonly TurnTrace[], of: number): WeakTurn {
  const seen = traces.filter((t) => t.of === of && (t.slip ?? 0) < of && (t.stall ?? 0) < of).slice(-RECENT_TRIES);
  const tries = seen.length;
  const slips = seen.flatMap((t) => t.slip ?? []);
  const slip = most(slips);
  if (slip.times >= MIN_SLIPS && slip.times >= (tries < MIN_TRIES ? tries : slips.length) * SLIP_SHARE) {
    const wrong = mostly(seen.flatMap((t) => (t.slip === slip.at && t.wrong ? [t.wrong] : [])));
    return { state: "slip", at: slip.at, times: slip.times, all: slips.length, tries, ...(wrong && { wrong }) };
  }
  if (tries < MIN_TRIES) return { state: "few", have: tries, need: MIN_TRIES };
  if (slips.length >= Math.max(MIN_SLIPS, tries * 0.2)) return { state: "spread", times: slips.length, tries };
  const stalls = seen.flatMap((t) => t.stall ?? []);
  const stall = most(stalls);
  if (stall.times >= MIN_STALLS && stall.times >= tries * STALL_SHARE) return { state: "stall", at: stall.at, times: stall.times, all: stalls.length, tries };
  return { state: "clear", tries };
}
