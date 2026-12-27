/**
 * "Mixed, like real solves": cases in the proportions a random scramble
 * brings them, instead of one length over and over.
 *
 * Cross, one fixed colour: every one of the 190 080 places the four edges can
 * be in, counted breadth first in face turns (the test beside this file counts
 * them again). About half are 6 moves, a quarter 5, a fifth 7; the average is
 * 5.8. An 8 comes up once in 1 900 solves, 3 or fewer in fewer than one of 100.
 *
 * XCross and XXCross, with fixed slots: samples of 20 000 and 3 000 random
 * states (scripts/cross-length-distribution.ts). In a solve you would pick the
 * easiest slot, so real ones are a little shorter.
 */

import type { TrainerType } from "../../types/trainer";

const CROSS = { 1: 15, 2: 158, 3: 1394, 4: 9809, 5: 46381, 6: 97254, 7: 34966, 8: 102 };
/** Optimal length → how often. */
export const LENGTHS: Partial<Record<TrainerType, Readonly<Record<number, number>>>> = {
  cross: CROSS,
  // Shorter ones hardly ever need the idea.
  "cross-along": { 6: CROSS[6], 7: CROSS[7] },
  "cross-bottom": { 6: CROSS[6], 7: CROSS[7] },
  "cross-corner": CROSS,
  "cross-edge": CROSS,
  "cross-pair": CROSS,
  "cross-pairs": CROSS,
  xcross: { 4: 8, 5: 60, 6: 546, 7: 3717, 8: 11222, 9: 4435, 10: 11 },
  xxcross: { 7: 11, 8: 54, 9: 540, 10: 1810, 11: 585 },
};

export const canMix = (type: TrainerType): boolean => LENGTHS[type] !== undefined;

/** A length drawn with those weights; `random` in [0, 1). */
export function pickMixedLevel(type: TrainerType, random: () => number = Math.random): number | null {
  const weights = LENGTHS[type];
  if (!weights) return null;
  const entries = Object.entries(weights);
  let at = random() * entries.reduce((sum, [, n]) => sum + n, 0);
  for (const [length, n] of entries) {
    at -= n;
    if (at < 0) return Number(length);
  }
  return Number(entries.at(-1)![0]);
}
