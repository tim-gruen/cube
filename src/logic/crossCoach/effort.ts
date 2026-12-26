/**
 * How easy a cross solution is to turn at speed, two-handed, cross on the
 * bottom. A RULE OF THUMB: the numbers are judgement, set so that cases with
 * a clear best answer come out right (effort.test.ts), not measured on
 * anyone's hands. Only differences of about half a point or more mean
 * anything. One point is about one comfortable R turn.
 *
 * - Face: U is a finger flick, R and L a wrist turn, D a ring finger, F an
 *   index finger that has to reach round, B needs a hand taken off.
 *   Every move also has to be planned and remembered: even U is not cheap, so a
 *   longer solution has to earn its extra move.
 * - Half turns cost more than a quarter and less than two.
 * - Wrists: a hand turns its side one quarter either way from its rest
 *   position; beyond that it has to regrip, as it does when the same hand
 *   keeps turning the same way. The first grip is free (chosen in
 *   inspection), so R2 or R F R are comfortable at first, a third R is not.
 * - F and D want a hand at rest to turn them; with both wrists turned they are
 *   awkward. After R' the index finger is right at F (as in a sledgehammer).
 * - Opposite sides run together (R L', U D'), except F with B.
 */

import { B, D, F, L, R, U, faceOf, isHalf, isOpposite } from "./crossModel";

const QUARTER: Record<number, number> = { [U]: 0.95, [R]: 1.1, [L]: 1.15, [D]: 1.35, [F]: 1.5, [B]: 3 };
const HALF: Record<number, number> = { [U]: 1.3, [R]: 1.6, [L]: 1.65, [D]: 1.9, [F]: 2.3, [B]: 4.4 };
const REGRIP = 0.7;
const NO_HAND_AT_REST = 0.4;
/** The second of two opposite turns done together costs this share of itself. */
const TOGETHER = 0.75;
const F_WITH_B = 0.4;

const WRIST = [-1, 0, 1];
/** How far each amount (quarter, half, prime) turns the wrist; a half turn goes from one end to the other. */
const WRIST_TURNS = [[1], [2, -2], [-1]];
/** Wrists of both hands as one number 0..8; 4: both at rest. */
const grip = (right: number, left: number) => (right + 1) * 3 + left + 1;

export interface Effort {
  effort: number;
  /** Times a hand has to let go, B turns included. */
  regrips: number;
}

/** The cheapest way to grip through the moves (over every wrist position of both hands). */
export function effortOf(moves: readonly number[]): Effort {
  // The least effort that leaves the hands in each grip, and its regrips.
  let best = new Array<number>(9).fill(0);
  let regrips = new Array<number>(9).fill(0);
  moves.forEach((m, i) => {
    const face = faceOf(m);
    let cost = (isHalf(m) ? HALF : QUARTER)[face];
    if (i > 0 && isOpposite(moves[i - 1], m)) cost = face === F || face === B ? cost + F_WITH_B : cost * TOGETHER;
    const next = new Array<number>(9).fill(Infinity);
    const nextRegrips = new Array<number>(9).fill(0);
    const reach = (to: number, value: number, count: number) => {
      if (value < next[to] - 1e-9 || (value < next[to] + 1e-9 && count < nextRegrips[to])) {
        next[to] = value;
        nextRegrips[to] = count;
      }
    };
    for (let s = 0; s < 9; s++) {
      if (best[s] === Infinity) continue;
      const right = WRIST[Math.floor(s / 3)];
      const left = WRIST[s % 3];
      if (face === R || face === L) {
        const wrist = face === R ? right : left;
        for (const from of WRIST) {
          for (const by of WRIST_TURNS[m % 3]) {
            const to = from + by;
            if (to < -1 || to > 1) continue;
            const regrip = from === wrist ? 0 : 1;
            reach(face === R ? grip(to, left) : grip(right, to), best[s] + cost + regrip * REGRIP, regrips[s] + regrip);
          }
        }
      } else if (face === B) {
        // A hand lets go and both come back to rest: the regrip is part of B's price.
        reach(grip(0, 0), best[s] + cost, regrips[s] + 1);
      } else {
        const free = face === U || right === 0 || left === 0 || (face === F && right === -1);
        reach(s, best[s] + cost + (free ? 0 : NO_HAND_AT_REST), regrips[s]);
      }
    }
    best = next;
    regrips = nextRegrips;
  });
  let end = 0;
  for (let s = 1; s < 9; s++) if (best[s] < best[end] - 1e-9 || (best[s] < best[end] + 1e-9 && regrips[s] < regrips[end])) end = s;
  return { effort: Math.round(best[end] * 100) / 100, regrips: regrips[end] };
}

export type YTurn = "y" | "y'" | "y2";
export const Y_TURNS: readonly YTurn[] = ["y", "y'", "y2"];
// After y the right side is in front: what was R is now F, F is L, L is B, B is R.
const AFTER_Y: Record<number, number> = { [U]: U, [D]: D, [R]: F, [F]: L, [L]: B, [B]: R };
const QUARTERS: Record<YTurn, number> = { y: 1, y2: 2, "y'": 3 };

/** The same turns, named after turning the whole cube first. */
export function afterRotation(moves: readonly number[], rotation: YTurn): number[] {
  return moves.map((m) => {
    let face = faceOf(m);
    for (let i = 0; i < QUARTERS[rotation]; i++) face = AFTER_Y[face];
    return face * 3 + (m % 3);
  });
}
