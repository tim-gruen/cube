/**
 * Asking for the next pair without letting go of the cube: the face the cross
 * is on, turned four times the same way (crossTraining/retryGesture, the same
 * sign as in the cross trainer). It leaves the cube as it was, so its turns
 * are taken out before a try is read: they are no part of the F2L.
 *
 * Pure.
 */

import { GESTURE_GAP_MS, GESTURE_TURNS } from "../crossTraining/retryGesture";

export interface WithoutAsking<T> {
  moves: T[];
  /** After so many of the turns kept, each time it was asked. */
  askedAt: number[];
  /** Where the kept turn (or their end) stood among all of them. */
  raw: (kept: number) => number;
}
export function withoutAsking<T extends { move: string; timestamp: number }>(moves: readonly T[], bottom: string): WithoutAsking<T> {
  const kept: number[] = [];
  const askedAt: number[] = [];
  let run = 0;
  moves.forEach((m, i) => {
    const prev = moves[i - 1];
    run = m.move[0] !== bottom ? 0 : run > 0 && prev.move === m.move && m.timestamp - prev.timestamp <= GESTURE_GAP_MS ? run + 1 : 1;
    kept.push(i);
    if (run < GESTURE_TURNS) return;
    kept.length -= GESTURE_TURNS;
    askedAt.push(kept.length);
    run = 0;
  });
  return { moves: kept.map((i) => moves[i]), askedAt, raw: (n) => (n < kept.length ? kept[n] : n > 0 ? kept[n - 1] + 1 : 0) };
}
