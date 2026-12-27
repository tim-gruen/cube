/**
 * A short scramble to a cross: 9 to 11 turns instead of the solver's 20, so
 * there are more tries in the same time.
 *
 * What makes it as good as a long one for these exercises:
 *
 * - THE CROSS IS REALLY RANDOM. The place of the four cross edges is drawn
 *   first, every one of the asked length equally likely (all 190 080 are
 *   known). The turns are found afterwards, for that place. How short they
 *   are cannot change which crosses come up.
 * - THE REST STAYS RANDOM when it was: which turns are taken depends on the
 *   cross edges, hardly on the other pieces, so a few turns only move a mixed
 *   rest around. A pair solved in the last try would stay together too often,
 *   so for the exercises with pairs the number of corners already sitting at
 *   their edge is drawn as well, as often as in random cubes (`JOINED`).
 * - A rest that is not mixed (a solved cube, a last layer) stays recognisable
 *   after so few turns. Then there is no short way, only the case (a random
 *   cube with that cross), and the solver makes a full scramble to it. That is
 *   the first one, and now and then a cross of 7 nothing short is found for.
 *
 * What makes it no help to the solver of it:
 *
 * - Taking back any number of its last turns is never part of a shortest way,
 *   and from the second one on always at least two turns longer.
 * - No three turns in a row of any shortest way are in it, forwards or
 *   backwards.
 * - No face twice in a row, no R L R, no R U R', no two faces in turn, at
 *   least five faces, at most two half turns. The start is random, so two
 *   scrambles have nothing in common.
 *
 * Numbers: scripts/short-scrambles.ts.
 *
 * THE SAME ONCE MORE. When a case comes back, only what the exercise is about has
 * to be where it was: the cross, with the piece that was followed or the pair
 * that came after it (`keep`). The other pieces come as the turns bring them.
 *
 * How: walk at random from where the edges are to three turns before the end,
 * and look whether the place wanted is three turns away. About one walk in
 * sixty is. A few milliseconds in all. With a corner and an edge to bring along
 * it is four turns and far more walks: a tenth of a second or two.
 */

import { CORNER_FACELETS, EDGE_FACELETS, type Frame, type Move, type State, applyMoves, reframe, unreframe } from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { randomState } from "@wodzik/cubecore/solve";
import { CROSS_HOME, type CrossState, MOVES, crossKey, readCross, turn } from "../crossCoach/crossModel";
import { cornerTurn, edgeTurn, piecesOf } from "./pieces";

/**
 * Turns of a scramble, by how many pairs the exercise is about. With two pairs
 * in, nine turns leave their pieces too close together: the next two pairs were
 * a third of a turn shorter than on random cubes. After eleven it is a sixth.
 */
export const SHORT_LENGTH = [9, 10, 11] as const;
/** So many more when nothing is found. */
const LONGER = 2;
const TAIL = 3;
const WALKS = 6000;
/** With a pair's corner (and its edge) to bring along. */
const TAIL_WITH = 4;
const WALKS_WITH = { corner: 8000, both: 40_000 } as const;

// ─── every place the cross edges can be in ───

let table: { distance: Int8Array; byLength: CrossState[][] } | null = null;

/** Breadth first from the solved cross; about a tenth of a second, once. */
export function crossTable() {
  if (!table) for (const _ of tableInSteps());
  return table!;
}
/** The same in steps of well under a frame, for a page that must not stand still. */
export function* tableInSteps(): Generator<void> {
  if (table) return;
  const distance = new Int8Array(24 ** 4).fill(-1);
  const byLength: CrossState[][] = [[CROSS_HOME]];
  distance[crossKey(CROSS_HOME)] = 0;
  for (let d = 1; byLength[d - 1].length; d++) {
    byLength[d] = [];
    let n = 0;
    for (const s of byLength[d - 1]) {
      if (++n % 500 === 0) yield;
      for (let m = 0; m < 18; m++) {
        const next = turn(s, m);
        const key = crossKey(next);
        if (distance[key] >= 0) continue;
        distance[key] = d;
        byLength[d].push(next);
      }
    }
  }
  byLength.pop();
  table = { distance, byLength };
}

// ─── how mixed the rest is ───

/** The 24 places where a corner meets an edge: their stickers on the two faces they share. */
const MEETING: { corner: [number, number]; edge: [number, number] }[] = [];
/** The same as pieces at home: corner sticker × 54 + edge sticker → whether it is an F2L pair. */
const BELONG = new Map<number, boolean>();
const faceOfSticker = (x: number) => Math.floor(x / 9);
CORNER_FACELETS.forEach((c, i) => {
  EDGE_FACELETS.forEach(([a, b], j) => {
    const beside = (e: number) => c.find((x) => faceOfSticker(x) === faceOfSticker(e));
    const [ca, cb] = [beside(a), beside(b)];
    if (ca === undefined || cb === undefined) return;
    MEETING.push({ corner: [ca, cb], edge: [a, b] });
    // The bottom corners and the edges between the layers.
    BELONG.set(ca * 54 + a, i >= 4 && j >= 8);
    BELONG.set(cb * 54 + b, i >= 4 && j >= 8);
  });
});

/**
 * Corners sitting at an edge they belong to, of the 24 places where a corner
 * meets an edge: all of them (a random cube has one), and those that are an
 * F2L pair, in its slot or not. `held`: with the cross at the bottom.
 */
export function joined(held: State): { all: number; pairs: number } {
  let all = 0;
  let pairs = 0;
  for (const { corner, edge } of MEETING) {
    const found = BELONG.get(held[corner[0]] * 54 + held[edge[0]]);
    // Both sides: one alone can also be the corner's neighbour round the other way.
    if (found === undefined || !BELONG.has(held[corner[1]] * 54 + held[edge[1]])) continue;
    all++;
    if (found) pairs++;
  }
  return { all, pairs };
}

/** A cube with more than this many joined is not mixed: 1 random cube in 1000. */
export const MIXED_UP_TO = 5;
/** To start from it may be more: a cross with two pairs in is a usual end of a try. Its pieces are pulled apart by the turns, and the result is checked. */
export const START_UP_TO = 11;
/** How often 0, 1, 2… F2L pairs are already joined on a random cube (counted, scripts/short-scrambles.ts). */
export const JOINED = [0.844, 0.147, 0.009];
/** The same for the other 20. */
export const JOINED_ELSE = [0.435, 0.364, 0.15, 0.04, 0.011];

// ─── the way there ───

const face = (m: number) => Math.floor(m / 3);
const inverse = (m: number) => face(m) * 3 + (2 - (m % 3));
const opposite = (a: number, b: number) => Math.abs(face(a) - face(b)) === 3;

/** Whether `m` may follow: no face twice, no R L R, no R U R'. */
export function follows(way: readonly number[], m: number): boolean {
  const last = way.at(-1);
  if (last === undefined) return true;
  if (face(last) === face(m)) return false;
  const before = way.at(-2);
  if (before === undefined || face(before) !== face(m)) return true;
  if (opposite(last, m) || inverse(before) === m) return false;
  const third = way.at(-3);
  return third === undefined || face(third) !== face(last); // R U R2 U2
}

/** The whole scramble: enough faces, few half turns. */
export function varied(way: readonly number[]): boolean {
  const used = new Array(6).fill(0);
  let halves = 0;
  for (const m of way) {
    used[face(m)]++;
    if (m % 3 === 1) halves++;
  }
  return halves <= 2 && used.filter(Boolean).length >= 5 && Math.max(...used) <= 3;
}

/** Turns in a row a shortest way and the scramble (or the scramble backwards) may not have in common. */
const IN_COMMON = 3;
const code = (ms: readonly number[]) => ms.reduce((a, m) => a * 18 + m, 0);

/** Every such stretch of all the shortest ways from `s`. */
function stretches(s: CrossState, length: number, distance: Int8Array): { size: number; codes: Set<number> } {
  const size = Math.min(IN_COMMON, length);
  const codes = new Set<number>();
  const walk = (at: CrossState, way: number[]) => {
    if (way.length >= size) codes.add(code(way.slice(-size)));
    const left = distance[crossKey(at)];
    for (let m = 0; left > 0 && m < 18; m++) {
      const next = turn(at, m);
      if (distance[crossKey(next)] < left) walk(next, [...way, m]);
    }
  };
  walk(s, []);
  return { size, codes };
}

function givesAway(way: readonly number[], { size, codes }: { size: number; codes: Set<number> }): boolean {
  const back = way.map(inverse).reverse();
  for (let i = 0; i + size <= way.length; i++) if (codes.has(code(way.slice(i, i + size))) || codes.has(code(back.slice(i, i + size)))) return true;
  return false;
}

/**
 * Turning back is no way to solve it: `at`, the cross after each turn. A cross
 * of 7 or 8 is as far from solved as crosses get, so there it is one turn longer.
 */
function noWayBack(at: readonly CrossState[], length: number, distance: Int8Array): boolean {
  const n = at.length - 1;
  for (let back = 1; back <= n; back++) if (back + distance[crossKey(at[n - back])] < length + (back === 1 || length >= 7 ? 1 : 2)) return false;
  return true;
}

export interface ShortScramble {
  /** As the cube names its faces. Null: no short way; `state` is the case for a full scramble. */
  moves: Move[] | null;
  state: State;
}

export interface ShortOptions {
  /** This very place of the cross edges, as in this state (as held, cross down). */
  like?: State;
  /** Any cube with this cross. */
  cross?: CrossState;
  /** With `like`: this pair's corner as well, and its edge, exactly as there. */
  keep?: { slot: F2LSlot; pieces: "corner" | "both" };
  /** How many pairs the exercise is about; from one on, joined ones come as often as in random cubes. */
  pairs?: 0 | 1 | 2;
  random?: () => number;
}

/** A cross whose shortest way has `asked` turns (or the one of `like`), and how to get there from `from`. */
export function shortScramble(from: State, frame: Frame, asked: number, { like, cross, keep, pairs = 0, random = Math.random }: ShortOptions = {}): ShortScramble {
  const { distance, byLength } = crossTable();
  const target = like ? readCross(reframe(like, frame)) : cross ?? byLength[asked]?.[Math.floor(random() * byLength[asked].length)];
  if (!target) throw new Error(`No cross of ${asked} turns`);
  const length = distance[crossKey(target)];
  const long = (): ShortScramble => ({ moves: null, state: like ?? unreframe(randomState({ place: { pieces: new Map(target.map((v, i) => [{ kind: "edge", id: 4 + i }, v])) }, random }), frame) });
  const held = reframe(from, frame);
  const start = readCross(held);
  // A cross of 8 with more to bring along: hardly ever found, and long looked for.
  if (!start || joined(held).all > START_UP_TO || (keep && length > 7)) return long();
  // What comes along with the cross: one number, 0 without it.
  const both = keep?.pieces === "both";
  const alongOf = (s: State) => {
    const p = keep && piecesOf(s, keep.slot);
    return p ? p.corner * 24 + (both ? p.edge : 0) : 0;
  };
  const alongTurn = (v: number, m: number) => (keep ? cornerTurn(Math.floor(v / 24), m) * 24 + (both ? edgeTurn(v % 24, m) : 0) : 0);
  const [startAlong, targetAlong] = [alongOf(held), like ? alongOf(reframe(like, frame)) : 0];
  const placeKey = (s: CrossState, along: number) => crossKey(s) * 576 + along;
  const [tailTurns, walks] = keep ? [TAIL_WITH, WALKS_WITH[keep.pieces]] : [TAIL, WALKS];
  // Asked for the cross the cube has already: nothing to scramble.
  if (like && placeKey(start, startAlong) === placeKey(target, targetAlong)) return { moves: [], state: from };
  const draw = (shares: readonly number[]) => {
    let i = 0;
    for (let r = random() - shares[0]; r > 0 && i < shares.length - 1; r -= shares[i]) i++;
    return i;
  };
  const wanted = pairs ? { pairs: draw(JOINED), others: draw(JOINED_ELSE) } : null;

  const solution = stretches(target, length, distance);

  // Three (four) turns before the end, by the place of the pieces.
  const tails = new Map<number, number[][]>();
  const back = (s: CrossState, along: number, tail: number[]) => {
    if (tail.length === tailTurns) {
      const key = placeKey(s, along);
      const known = tails.get(key);
      if (known) known.push(tail);
      else tails.set(key, [tail]);
      return;
    }
    for (let m = 0; m < 18; m++) if (!tail.length || face(tail[0]) !== face(m)) back(turn(s, inverse(m)), alongTurn(along, inverse(m)), [m, ...tail]);
  };
  back(target, targetAlong, []);

  const shortest = Math.max(SHORT_LENGTH[pairs], length + 2);
  for (let turns = shortest; turns <= shortest + LONGER; turns++) {
    for (let w = 0; w < walks; w++) {
      const way: number[] = [];
      let along = startAlong;
      const at = [start];
      while (way.length < turns - tailTurns) {
        // Half turns are two turns for the hand, so they come up less often.
        const m = Math.floor(random() * 6) * 3 + (random() < 0.15 ? 1 : random() < 0.5 ? 0 : 2);
        if (!follows(way, m)) continue;
        way.push(m);
        at.push(turn(at[at.length - 1], m));
        along = alongTurn(along, m);
      }
      for (const tail of tails.get(placeKey(at[at.length - 1], along)) ?? []) {
        const whole = [...way];
        const all = [...at];
        for (const m of tail) {
          if (!follows(whole, m)) break;
          whole.push(m);
          all.push(turn(all[all.length - 1], m));
        }
        if (whole.length < turns || !varied(whole) || !noWayBack(all, length, distance) || givesAway(whole, solution)) continue;
        const moves = whole.map((m) => ({ ...MOVES[m], family: frame.face[MOVES[m].family as "U"] }));
        const state = applyMoves(from, moves);
        const after = joined(reframe(state, frame));
        if (wanted ? after.pairs === wanted.pairs && after.all - after.pairs === wanted.others : after.all <= MIXED_UP_TO) return { moves, state };
      }
    }
  }
  return long();
}
