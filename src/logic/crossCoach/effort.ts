/**
 * How easy a cross solution is to plan and turn at speed, two-handed, cross
 * on the bottom. A RULE OF THUMB: the numbers are judgement, set so that
 * cases with a clear best answer come out right (effort.test.ts), not
 * measured on anyone's hands. The user's own turning speed does not change
 * them, on purpose: a sequence they turn slowly may be one to practise, not
 * one to avoid (see logic/turnSpeed.ts). Only differences of about NOTICEABLE
 * or more mean anything. One point is about turning one R.
 *
 * That turns can be scored by finger and wrist, following the position of
 * both hands, is an old idea (trangium's Movecount Coefficient; see
 * docs/coach/01-research.md, section 5). This is a small model of its own for
 * crosses, which are planned, not known by heart:
 *
 * - Every move costs something to plan and remember, whatever it turns. So a
 *   longer solution wins only by a clear margin, fluent or not.
 * - Wrists: R and L turn a wrist one quarter either way from rest; beyond that
 *   the hand has to regrip. Turning back what it has just turned is the easy
 *   half of a trigger (R … R'); running on the same way (R … R) is not.
 * - Fingers: an index finger pulls U towards itself (right U, left U') or
 *   pushes it back; two fingers flick U2; ring fingers pull D' (right) and D
 *   (left). F is reached for from rest, but lies right under the index finger
 *   once the wrist has turned down: R' F, L F'. Which finger does a turn is
 *   not given: the cheapest way through the whole sequence counts.
 * - The same finger twice in a row has to go back first. Turns that alternate
 *   between the hands overlap.
 * - F and D next to each other pull the hands apart; D F D' is no trigger.
 * - B makes a hand let go. Dear in the middle, where it has to come back
 *   between two turns; less so as the first turn (the hand is put there while
 *   planning) or the last (the first pair needs a new grip anyway).
 * - Opposite sides run together (R L', U D'), except F with B.
 *
 * R U R', R' F R, the sledgehammer and its inverse, R U' R', L' U' L and the
 * other mirrors come out cheap from these rules alone; there is no list of
 * known triggers. Left and right are exact mirrors.
 */

import { B, D, F, L, R, U, faceOf, isHalf, isOpposite } from "./crossModel";

/** Smaller differences in effort are not worth talking about. */
export const NOTICEABLE = 0.5;

export const PLAN = 0.9;
const WRIST = 0.9;
const WRIST_BACK = 0.6;
const WRIST_ON = 1.1;
const WRIST_HALF = 1.5;
/** A hand still feels its last wrist turn with at most this many turns in between. */
const RECENT = 2;
const REGRIP = 0.9;
const B_TURN = 1.3;
const B_HALF = 2.7;
/** For B a hand leaves its grip, and comes back to it. */
const LEAVE = 0.75;
const COME_BACK = 0.75;
const SAME_FINGER = 0.5;
const HANDS_ALTERNATE = 0.1;
/** Saved when two opposite sides are turned at once; F and B get in each other's way instead. */
const TOGETHER = 0.25;
const F_WITH_B = 0.4;
/** F and D right after one another: one is reached for on top, the other from below, and the cube tips. */
const D_WITH_F = 0.25;
/** A hand not at rest: chosen for the start, and left so for the first pair. */
const START_TURNED = 0.1;
const END_TURNED = 0.2;

/**
 * One finger's turn of a layer, by the wrist of its hand: turned down (as
 * after R'), at rest, turned up (as after R). In the RIGHT hand's terms;
 * the left is its mirror.
 */
type ByWrist = readonly [down: number, rest: number, up: number];
const INDEX = 1;
const RING = 2;
const THUMB = 3;
const FINGERS: Record<number, { pull: ByWrist; push: ByWrist; half: ByWrist; pulls: 1 | -1; puller: number; pusher: number }> = {
  // U pulled, U' pushed back; after R the index finger is over U already.
  [U]: { pull: [1.1, 0.75, 0.65], push: [1.2, 0.95, 1], half: [1.6, 1.15, 1.1], pulls: 1, puller: INDEX, pusher: INDEX },
  // F pulled over the top edge, F' pushed up by the thumb.
  [F]: { pull: [0.7, 1.05, 1.4], push: [0.9, 1.2, 1.3], half: [1.55, 1.8, 2.15], pulls: 1, puller: INDEX, pusher: THUMB },
  [D]: { pull: [1.35, 1.15, 1.35], push: [1.6, 1.4, 1.6], half: [2.1, 1.9, 2.1], pulls: -1, puller: RING, pusher: RING },
};

/** What did the last turn: 0 nothing yet (or a hand that let go), else hand × 4 + finger (0: the wrist) + 1. */
const DOERS = 9;
const doer = (hand: number, finger: number) => 1 + hand * 4 + finger;
/** A state: wrist of the right hand (0..2), of the left (0..2, mirrored: up is after L'), last doer. */
const STATES = 9 * DOERS;
const AT_REST = 4 * DOERS;

export interface Effort {
  effort: number;
  /** Times a hand has to let go, B turns included. */
  regrips: number;
}

interface Way {
  to: number;
  cost: number;
  regrip: number;
}

/** Every way to do turn `m` from state `s`, but for what the turns before it change (see `run`). Worked out once. */
const waysCache: Way[][] = new Array(STATES * 18);
function waysOf(s: number, m: number): Way[] {
  const key = s * 18 + m;
  return (waysCache[key] ??= findWays(s, m));
}
function findWays(s: number, m: number): Way[] {
  const face = faceOf(m);
  const last = s % DOERS;
  const wrists = [Math.floor(s / DOERS / 3), Math.floor(s / DOERS) % 3];
  const lastHand = last ? Math.floor((last - 1) / 4) : -1;
  const state = (right: number, left: number, by: number) => (right * 3 + left) * DOERS + by;
  if (face === B) return [{ to: AT_REST, cost: isHalf(m) ? B_HALF : B_TURN, regrip: 1 }];
  const out: Way[] = [];
  const hand = face === L ? 1 : 0;
  /** +1 / −1 in the terms of a hand; half: 2. */
  const own = (h: number) => (isHalf(m) ? 2 : (m % 3 === 0 ? 1 : -1) * (h ? -1 : 1));
  if (face === R || face === L) {
    const alternate = lastHand >= 0 && lastHand !== hand ? HANDS_ALTERNATE : 0;
    for (let from = 0; from < 3; from++) {
      const regrip = from === wrists[hand] ? 0 : 1;
      for (const by of isHalf(m) ? [2, -2] : [own(hand)]) {
        const to = from + by;
        if (to < 0 || to > 2) continue;
        out.push({ to: hand ? state(wrists[0], to, doer(1, 0)) : state(to, wrists[1], doer(0, 0)), cost: regrip * REGRIP - alternate, regrip });
      }
    }
    return out;
  }
  const f = FINGERS[face];
  for (const h of [0, 1]) {
    const how = own(h) === 2 ? "half" : own(h) === f.pulls ? "pull" : "push";
    const by = doer(h, how === "push" ? f.pusher : f.puller);
    const cost = f[how][wrists[h]] + (by === last ? SAME_FINGER : 0) - (lastHand >= 0 && lastHand !== h ? HANDS_ALTERNATE : 0);
    out.push({ to: state(wrists[0], wrists[1], by), cost, regrip: 0 });
  }
  return out;
}

const START = Array.from({ length: STATES }, (_, s) => {
  if (s % DOERS) return Infinity;
  const [right, left] = [Math.floor(s / DOERS / 3), Math.floor(s / DOERS) % 3];
  return START_TURNED * (Math.abs(right - 1) + Math.abs(left - 1));
});
const END = Array.from({ length: STATES }, (_, s) => END_TURNED * (Math.abs(Math.floor(s / DOERS / 3) - 1) + Math.abs((Math.floor(s / DOERS) % 3) - 1)));

/** The part of a turn's cost the turns before it settle, whatever the grip. */
function given(moves: readonly number[], i: number): number {
  const m = moves[i];
  const face = faceOf(m);
  let cost = 0;
  if (i > 0 && isOpposite(moves[i - 1], m)) cost += face === F || face === B ? F_WITH_B : -TOGETHER;
  if (i > 0 && ((face === D && faceOf(moves[i - 1]) === F) || (face === F && faceOf(moves[i - 1]) === D))) cost += D_WITH_F;
  if (face === B) return cost + (i > 0 ? LEAVE : 0) + (i < moves.length - 1 ? COME_BACK : 0);
  if (face !== R && face !== L) return cost;
  if (isHalf(m)) return cost + WRIST_HALF;
  for (let k = i - 1; k >= 0 && k >= i - 1 - RECENT; k--) {
    if (faceOf(moves[k]) === B) break;
    if (faceOf(moves[k]) !== face) continue;
    if (isHalf(moves[k])) break;
    return cost + (moves[k] === m ? WRIST_ON : WRIST_BACK);
  }
  return cost + WRIST;
}

// Reused from call to call: a cross has hundreds of solutions to score, each from four sides.
let best = new Float64Array(STATES);
let regrips = new Uint8Array(STATES);
let nextBest = new Float64Array(STATES);
let nextRegrips = new Uint8Array(STATES);

/** Fills `best` with the least turning cost that leaves the hands in each state, and `regrips` with its regrips. */
function run(moves: readonly number[]): void {
  best.set(START);
  regrips.fill(0);
  for (let i = 0; i < moves.length; i++) {
    const base = given(moves, i);
    nextBest.fill(Infinity);
    for (let s = 0; s < STATES; s++) {
      if (best[s] === Infinity) continue;
      for (const w of waysOf(s, moves[i])) {
        const value = best[s] + base + w.cost;
        const count = regrips[s] + w.regrip;
        if (value < nextBest[w.to] - 1e-9 || (value < nextBest[w.to] + 1e-9 && count < nextRegrips[w.to])) {
          nextBest[w.to] = value;
          nextRegrips[w.to] = count;
        }
      }
    }
    [best, nextBest] = [nextBest, best];
    [regrips, nextRegrips] = [nextRegrips, regrips];
  }
}

/** The easiest way to turn the moves, over every finger and grip. */
export function effortOf(moves: readonly number[]): Effort {
  run(moves);
  let end = 0;
  let least = Infinity;
  for (let s = 0; s < STATES; s++) {
    const value = best[s] + END[s];
    if (value < least - 1e-9 || (value < least + 1e-9 && regrips[s] < regrips[end])) [end, least] = [s, value];
  }
  return { effort: Math.round((least + moves.length * PLAN) * 100) / 100, regrips: regrips[end] };
}

const turning = (moves: readonly number[]) => {
  run(moves);
  return Math.min(...best);
};
const addedCache = new Map<number, number>();
/** What `move` adds to the turning after `before` and `last` (no planning): what its share of the time should follow. */
export function addedTurning(before: number | undefined, last: number, move: number): number {
  const key = ((before ?? 18) * 18 + last) * 18 + move;
  let cost = addedCache.get(key);
  if (cost === undefined) {
    const lead = before === undefined ? [last] : [before, last];
    addedCache.set(key, (cost = turning([...lead, move]) - turning(lead)));
  }
  return cost;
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
