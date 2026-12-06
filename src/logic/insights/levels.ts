/**
 * Level targets — rules of thumb per sub-X band (spec 4.11), shown only in
 * the scorecard's "vs sub-X" mode and labelled as such: what to train, not
 * a verdict. Nothing else reads them.
 *
 * Pure.
 */

import { TURN_ALLOWANCE_MS } from "./types";

export const LEVELS = [20, 15, 12, 10] as const;
export type Level = (typeof LEVELS)[number];

export interface LevelTargets {
  cross: number;
  f2l: number;
  oll: number;
  /** PLL + AUF */
  pll: number;
  /** The gap before a pair / before OLL / before PLL. */
  pairGap: number;
  ollGap: number;
  pllGap: number;
  f2lMoves: number;
  totalMoves: number;
}

export const LEVEL_TARGETS: Record<Level, LevelTargets> = {
  20: { cross: 2500, f2l: 11000, oll: 3000, pll: 3500, pairGap: 600, ollGap: 800, pllGap: 1000, f2lMoves: 36, totalMoves: 65 },
  15: { cross: 1800, f2l: 8000, oll: 2300, pll: 2900, pairGap: 400, ollGap: 600, pllGap: 700, f2lMoves: 32, totalMoves: 60 },
  12: { cross: 1400, f2l: 6300, oll: 1900, pll: 2400, pairGap: 300, ollGap: 400, pllGap: 500, f2lMoves: 30, totalMoves: 57 },
  10: { cross: 1200, f2l: 5200, oll: 1600, pll: 2000, pairGap: 200, ollGap: 300, pllGap: 400, f2lMoves: 28, totalMoves: 55 },
};

/** The band to aim for: the slowest one that is faster than (or equal to) the usual solve. Without a baseline: sub-20. */
export function autoLevel(medianMs: number | null): Level {
  if (medianMs === null) return 20;
  return LEVELS.find((l) => l * 1000 <= medianMs) ?? 10;
}

/** A scorecard row's targets; null: no target for that cell. */
export interface LevelCells {
  totalMs: number;
  lookMs: number;
  pauseMs: number;
  turnMs: number;
  moves: number | null;
}

/**
 * The targets of a scorecard row at a level. `row`: "cross", "f2l-1"…,
 * "f2l" (subtotal), "oll", "pll", "solve". Look = the gap target minus the
 * turning allowance; Pause = 0; Turn = Total − Look.
 */
export function levelCells(row: string, level: Level): LevelCells | null {
  const L = LEVEL_TARGETS[level];
  const cells = (totalMs: number, gap: number, moves: number | null): LevelCells => {
    const lookMs = Math.max(0, gap - TURN_ALLOWANCE_MS);
    return { totalMs, lookMs, pauseMs: 0, turnMs: totalMs - lookMs, moves };
  };
  if (row === "cross") return cells(L.cross, 0, null);
  if (/^f2l-\d$/.test(row)) return cells(L.f2l / 4, L.pairGap, Math.round((L.f2lMoves / 4) * 10) / 10);
  if (row === "f2l") return { ...cells(L.f2l, L.pairGap, L.f2lMoves), lookMs: Math.max(0, L.pairGap - TURN_ALLOWANCE_MS) * 4, turnMs: L.f2l - Math.max(0, L.pairGap - TURN_ALLOWANCE_MS) * 4 };
  if (row === "oll") return cells(L.oll, L.ollGap, null);
  if (row === "pll") return cells(L.pll, L.pllGap, null);
  if (row === "solve") {
    const look = Math.max(0, L.pairGap - TURN_ALLOWANCE_MS) * 4 + Math.max(0, L.ollGap - TURN_ALLOWANCE_MS) + Math.max(0, L.pllGap - TURN_ALLOWANCE_MS);
    return { totalMs: level * 1000, lookMs: look, pauseMs: 0, turnMs: level * 1000 - look, moves: L.totalMoves };
  }
  return null;
}
