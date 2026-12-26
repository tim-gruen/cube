/**
 * The pace of the lookahead drill, in turns a minute (a half turn is one).
 *
 * It starts at 60 % of the solver's own F2L pace, waiting included, and moves
 * in steps: two passed in a row, up; one missed, down. That staircase settles
 * where about seven in ten pass: hard enough to train, easy enough to hold.
 * Rules of thumb ([P] in docs/coach/01-research.md 2.2 D); the pace found by
 * passing and missing soon matters more than where it began.
 *
 * Pure.
 */

import type { CoachRow } from "../coach/types";

export const MIN_PACE = 60;
/** Above this a beat cannot be followed turn by turn. */
export const MAX_PACE = 240;
export const STEP = 10;
/** Share of the solver's own pace to begin with. */
export const START_SHARE = 0.6;
/** Nothing known about the solver. */
export const DEFAULT_PACE = 120;
export const DEFAULT_TURNS = 34;

export const beatMs = (pace: number) => 60_000 / pace;
export const clampPace = (pace: number) => Math.min(MAX_PACE, Math.max(MIN_PACE, Math.round(pace / 5) * 5));

/** What the solver's own solves say: turns in an F2L, and the pace to begin with. */
export interface Usual {
  turns: number;
  start: number;
  /** Solves it is made of; 0: the defaults. */
  solves: number;
}
export function usualOf(rows: readonly CoachRow[]): Usual {
  const good = rows.filter((r) => r.pairs.length === 4 && r.pairs.every((p) => p.ok));
  if (good.length < 5) return { turns: DEFAULT_TURNS, start: DEFAULT_PACE, solves: 0 };
  const turns = good.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0));
  const ms = good.reduce((a, r) => a + r.parts.f2l_wait + r.parts.f2l_turn, 0);
  const all = turns.reduce((a, x) => a + x, 0);
  return { turns: Math.round(all / good.length), start: clampPace((all / ms) * 60_000 * START_SHARE), solves: good.length };
}

export interface PaceState {
  pace: number;
  /** Passed in a row at this pace. */
  streak: number;
}
export function nextPace(s: PaceState, passed: boolean): PaceState {
  if (!passed) return { pace: Math.max(MIN_PACE, s.pace - STEP), streak: 0 };
  if (s.streak + 1 < 2) return { pace: s.pace, streak: s.streak + 1 };
  return { pace: Math.min(MAX_PACE, s.pace + STEP), streak: 0 };
}
