/**
 * How easy a cross solution is to plan and turn at speed, two-handed, cross
 * on the bottom. A RULE OF THUMB: the numbers are judgement, set so that
 * cases with a clear best answer come out right (coach.test.ts), not measured
 * on anyone's hands. Only differences of about NOTICEABLE or more mean
 * anything. One point is about one comfortable R turn.
 *
 * That turns can be scored by finger and wrist, following the position of
 * both hands, is an old idea (trangium's Movecount Coefficient; see
 * docs/coach/01-research.md, section 5). This is a small model of its own for
 * crosses, which are planned, not known by heart:
 *
 * - Every move costs something to plan and remember, whatever it turns. So a
 *   longer solution wins only by a clear margin.
 * - Face: R, L and U are easy, F has to be reached for, D is a ring finger, B
 *   makes a hand let go. B is dear, not forbidden: fast solvers do use it.
 * - Half turns cost more than a quarter and less than two.
 * - Wrists: a hand turns its side one quarter either way from its rest
 *   position; beyond that it has to regrip, as it does when the same hand
 *   keeps turning the same way. The first grip is free (chosen in
 *   inspection), so R2 or R F R are comfortable at first, a third R is not.
 *   Hands at rest at the end are ready for the first pair.
 * - F and D want a hand at rest to turn them; with both wrists turned they are
 *   awkward. After R' the index finger is right at F (as in a sledgehammer).
 * - Opposite sides run together (R L', U D'), except F with B.
 */

import { B, D, F, L, R, U, faceOf, isHalf, isOpposite } from "./crossModel";

/** Smaller differences in effort are not worth talking about. */
export const NOTICEABLE = 0.5;

const PLAN = 0.4;
const TURN: Record<number, number> = { [U]: 0.8, [R]: 0.9, [L]: 0.95, [F]: 1.1, [D]: 1.2, [B]: 2.3 };
const HALF_TURN = 1.6;
const REGRIP = 0.9;
const NO_HAND_AT_REST = 0.4;
/** The second of two opposite turns done together costs this share of its turn. */
const TOGETHER = 0.7;
const F_WITH_B = 0.4;
const WRIST_LEFT_TURNED = 0.2;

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
    let cost = TURN[face] * (isHalf(m) ? HALF_TURN : 1);
    if (i > 0 && isOpposite(moves[i - 1], m)) cost = face === F || face === B ? cost + F_WITH_B : cost * TOGETHER;
    cost += PLAN;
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
  best = best.map((value, s) => value + WRIST_LEFT_TURNED * (Math.abs(WRIST[Math.floor(s / 3)]) + Math.abs(WRIST[s % 3])));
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
