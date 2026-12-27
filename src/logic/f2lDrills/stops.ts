/**
 * "No stop inside the pair": what the drill of that name judges.
 *
 * A stop is the time between two turns of one pair. The wait before its first
 * turn is no part of it, however long: that is where the looking belongs, and
 * the exercise is to move it there (docs/coach/13-session.md).
 *
 * Whoever makes every turn slowly has no stop either, and has practised
 * nothing: the looking is hidden between all the turns. So the usual time
 * between two turns has a limit too, twice the solver's own in solves and
 * never under 0.4 s. That is slow enough to be no hurry. A rule of thumb.
 *
 * Kept with the attempt (`TrainerAttempt.pairStops`), so that the block, the
 * page and tomorrow's plan judge the same numbers. Pure.
 */

import type { TrainerAttempt } from "../../types/trainer";
import type { RawF2l } from "../f2lPatterns/rows";
import { read } from "../f2lPatterns/rows";
import { INSIDE_STOP_MS } from "../insights/gapTargets";
import { type PairSlot, rotatedIn } from "../lookahead/turns";
import { EVEN_MS, joined } from "./read";

/** top: only the top was turned, then looked · insert: just before the pair went in · middle: anywhere else. */
export type StopKind = "top" | "insert" | "middle";
export interface InsideStop {
  /** 1 … 4: its place in this F2L. */
  pair: number;
  /** With the cross down (the attempt's frame). */
  slot: PairSlot;
  ms: number;
  kind: StopKind;
}
export interface PairStops {
  /** The longest time between two turns of one pair, also when it is no stop. */
  longestMs: number;
  /** The usual one. */
  evenMs: number;
  /** Pairs in this F2L. */
  of: number;
  /** The longest of each pair, where it is INSIDE_STOP_MS or more. */
  stops: InsideStop[];
}
/** `max`: the longest stop allowed; `even`: the usual time between two turns. */
export interface StopMark {
  max: number;
  even: number;
}

/** An insert is a slot opened, the pair moved over it, and the slot closed. */
const INSERT_TURNS = 3;

/** Null: no pair had two turns. */
export function readStops(raw: RawF2l, known?: ReadonlySet<string>): PairStops | null {
  // where the pairs begin and end does not depend on how fast it was turned
  const { turns, pairs, views } = read({ ...raw, moves: raw.moves.map((m, i) => ({ ...m, relativeMs: i * EVEN_MS })), rotations: [] }, known);
  const all: number[] = [];
  let longest = 0;
  const stops: InsideStop[] = [];
  pairs.forEach((p, k) => {
    let worst: InsideStop | null = null;
    // quarter by quarter: U, a look and U again is a stop as well
    const begin = p.first > 0 ? turns[p.first - 1].last + 1 : 0;
    for (let q = begin, i = p.first; q < turns[p.last].last; q++) {
      const [from, to] = [raw.moves[q].relativeMs, raw.moves[q + 1].relativeMs];
      const ms = Math.max(0, to - from - rotatedIn(raw.rotations, from, to));
      longest = Math.max(longest, ms);
      // `i`: the turn this quarter is of; the two quarters of a half turn say nothing about the usual time
      const ends = q === turns[i].last;
      if (ends) all.push(ms);
      const onlyTop = p.tokens.slice(0, i + 1 - p.first).every((t) => t[0] === "U");
      const left = p.last - i + (ends ? 0 : 1);
      if (ends) i++;
      if (ms < INSIDE_STOP_MS || (worst && ms <= worst.ms)) continue;
      const kind = onlyTop ? "top" : left <= INSERT_TURNS || joined(views[q + 1], p.slots[0]) ? "insert" : "middle";
      worst = { pair: k + 1, slot: p.slots[0], ms: Math.round(ms), kind };
    }
    if (worst) stops.push(worst);
  });
  if (!all.length) return null;
  const sorted = [...all].sort((a, b) => a - b);
  return { longestMs: Math.round(longest), evenMs: Math.round(sorted[Math.floor(sorted.length / 2)]), of: pairs.length, stops };
}

export type StopVerdict = "passed" | "stopped" | "slow";
/** A stop comes first: that is what the exercise is about. */
export const judgeStops = (s: Pick<PairStops, "longestMs" | "evenMs">, m: StopMark): StopVerdict => (s.longestMs > m.max ? "stopped" : s.evenMs > m.even ? "slow" : "passed");

const LEAST_EVEN = 400;
/** Under the shortest stop there is, or no F2L could be too slow. */
const MOST_EVEN = 500;
/** `usual`: ms a turn of a pair takes in the user's solves; null: not known. */
export const evenLimit = (usual: number | null): number => (usual === null ? LEAST_EVEN : Math.min(MOST_EVEN, Math.max(LEAST_EVEN, Math.ceil((2 * usual) / 100) * 100)));

/** So many F2Ls between two looks back … */
export const TREND_EVERY = 4;
/** … and so many stops of one kind, and this share of all, before it is one. */
const SAME = 3;
const SHARE = 0.6;
/** What most of the stops of a block have in common; null: nothing. `tries`: those of the block. */
export function stopTrend(tries: readonly Pick<TrainerAttempt, "pairStops">[], max: number): { kind: StopKind; n: number; of: number } | null {
  const all = tries.flatMap((a) => a.pairStops?.stops ?? []).filter((s) => s.ms > max);
  for (const kind of ["top", "insert", "middle"] as const) {
    const n = all.filter((s) => s.kind === kind).length;
    if (n >= SAME && n >= all.length * SHARE) return { kind, n, of: all.length };
  }
  return null;
}
