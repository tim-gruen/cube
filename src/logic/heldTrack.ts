/**
 * A solve's orientation track read as the cube must have been held: through the
 * F2L of a finished cross the cross is down. How the gyroscope was set when it
 * was recorded can be off (until December 2026 every start of a solve took a
 * tilted, moving cube for a square one), and then most of its readings are
 * between two holds and the rotations among them are missing or wrong.
 *
 * `upright` puts the whole track right with one rotation: the cross's mean
 * direction through the F2L goes down the shortest way, and the sides are led
 * to the nearest quarter turn, which is where they are most of the time. Only
 * where that leaves no doubt. Further off, or with the sides halfway between
 * two holds, the front could be another one: nothing is said about the hold then.
 *
 * Pure.
 */

import { ALL_GRIPS, conjugate, gripQuaternion, multiply, normalize, rotateVec } from "@wodzik/cubecore/bluetooth";
import type { Grip, Quat } from "@wodzik/cubecore/bluetooth";
import { type Face, FACE_NORMAL } from "@wodzik/cubecore/core";
import type { RotationRecord } from "../types/solve";
import { type Vec, aroundUp, between, swing, unit, yawOf } from "./gyroHold";
import { type TimedTurn, type Told, heldByAlgorithm, heldTurns, recordOf } from "./heldTurns";
import { type TrackSample, angleBetween } from "./orientationTrack";

const DOWN: Vec = [0, -1, 0];
/** Fewer readings than this say nothing. */
const ENOUGH = 20;
/** Off by more than this, and which side is the front is a guess. */
const TOO_FAR_DEG = 60;
/** The sides this far from a quarter turn: between two holds. */
const HALFWAY_DEG = 38;
/** How much of one mind the readings must be (1: all the same). */
const SAME_UP = 0.75;
const SAME_SIDES = 0.3;
/** So many times more turns of one pair of sides than of the other leave no doubt which are the right and left one. */
const MOSTLY = 2;
/** In heldTurns' costs, where a reading that fits no hold is 4.5: another front than the one read, an algorithm far down the list of its case, one that does not fit at all. */
const OTHER_FRONT = [0, 6, 10, 6];
/** The gyroscope of a try just done is set right all the time (logic/gyroHold). */
const OTHER_FRONT_NOW = [0, 14, 18, 14];
/** … a turn held in another way than was read without knowing the algorithm. */
const OTHERWISE = 2;
const UNUSUAL = 12;
const FAR_DOWN = 10;
const UNFIT = 60;
/** Readings this long before and after an algorithm say something about it. */
const BESIDE_MS = 400;
/** Readings that fit no hold this badly (heldTurns' cost, 4.5 at most) say nothing. */
const NO_HOLD = 2.2;

/** Where the cross pointed on average from `from` to `to`; `same`: how much the readings agree. Null: too few. */
export function crossDirection(track: readonly TrackSample[], cross: Face, from: number, to: number): { mean: Vec; same: number } | null {
  const sum: [number, number, number] = [0, 0, 0];
  let n = 0;
  for (const { t, q } of track) {
    if (t < from || t > to) continue;
    const v = rotateVec(q, FACE_NORMAL[cross]);
    for (let k = 0; k < 3; k++) sum[k] += v[k];
    n++;
  }
  return n < ENOUGH ? null : { mean: unit(sum), same: Math.hypot(...sum) / n };
}

export interface Upright {
  /** What puts the track right, and by how much. */
  turn: Quat;
  deg: number;
  /** Which side is the front is clear too; else it is one of two: this one, or a quarter (1 or 3) on. */
  sure: boolean;
  other: 1 | 3;
}
/** `from`, `to`: the F2L, on the track's clock. Null: the cross was not down, or nobody can say. */
export function upright(track: readonly TrackSample[], cross: Face, from: number, to: number): Upright | null {
  const down = crossDirection(track, cross, from, to);
  if (!down) return null;
  const deg = between(down.mean, DOWN);
  if (down.same < SAME_UP || deg > TOO_FAR_DEG) return null;
  const tip = swing(down.mean, DOWN);
  // the four holds with the cross down are quarter turns of each other: any of them will do
  const one = conjugate(gripQuaternion(ALL_GRIPS.find((g) => g.face.D === cross)!));
  let c = 0;
  let s = 0;
  let n = 0;
  for (const { t, q } of track) {
    if (t < from || t > to) continue;
    const yaw = (yawOf(multiply(multiply(tip, q), one)) * Math.PI) / 180;
    c += Math.cos(4 * yaw);
    s += Math.sin(4 * yaw);
    n++;
  }
  const side = (Math.atan2(s, c) * 45) / Math.PI;
  return { turn: normalize(multiply(aroundUp(-side), tip)), deg: Math.max(deg, Math.abs(side)), sure: Math.abs(side) <= HALFWAY_DEG && Math.hypot(c, s) / n >= SAME_SIDES, other: side > 0 ? 3 : 1 };
}

export const turned = (track: readonly TrackSample[], turn: Quat): TrackSample[] => track.map(({ t, q }) => ({ t, q: normalize(multiply(turn, q)) }));

/** Turns of the right and left side for one of the front and back, from turn `from` on. */
function besideFront(grips: readonly Grip[], moves: readonly string[], from: number): number {
  let [rl, fb] = [1, 1];
  for (let i = from; i < moves.length; i++) {
    const { L, R, F, B } = grips[i].face;
    const side = moves[i][0];
    if (side === L || side === R) rl++;
    else if (side === F || side === B) fb++;
  }
  return rl / fb;
}

export interface Held {
  startRotation: string;
  rotations: RotationRecord[];
  /** The track put right by this. */
  turn: Quat;
}
/** An F2L (or a cross to its last pair) and what came after it. */
export interface HeldReading {
  track: readonly TrackSample[];
  moves: readonly TimedTurn[];
  cross: Face;
  /** The F2L on the track's clock, and its first turn. */
  from: number;
  to: number;
  inside: number;
  /** The algorithms each last layer step may have been done with, and its first turn. */
  steps: readonly { from: number; algs: readonly string[] }[];
}

/**
 * How the cube was held through a solve, and which turns took two layers. An
 * algorithm of the last layer that was turned to its end says how it was held:
 * where the track has the front a quarter turn off, it is the track that is
 * wrong. Null: it cannot be said.
 */
export function readHeld({ track, moves, cross, from, to, inside, steps }: HeldReading): Held | null {
  const up = upright(track, cross, from, to);
  if (!up) return null;
  const { turn } = up;
  return weighed({ track, moves, cross, inside, steps }, turn, up);
}

/**
 * The same for a try in a trainer, of which there may be no F2L to go by: the
 * hold is taken as the gyroscope has it, but for an algorithm that says better.
 */
export const readTry = (reading: Omit<HeldReading, "from" | "to">): Held | null => weighed(reading, { x: 0, y: 0, z: 0, w: 1 }, null);

/** What an algorithm costs, by the quarter turns the front has to be off for it. */
function fitting({ known, place }: { known: Map<number, Told>; place: number }, track: readonly TrackSample[], moves: readonly TimedTurn[], cross: Face, grips: readonly Grip[]): { known: Map<number, Told>; costs: number[] } {
  const turns = [...known.keys()].sort((a, b) => a - b);
  const [first, last] = [turns[0], Math.min(moves.length - 1, turns.at(-1)! + 1)];
  const here = track.filter((s) => s.t >= moves[first].relativeMs - BESIDE_MS && s.t <= moves[last].relativeMs + BESIDE_MS);
  const own = new Map([...known].map(([i, was]) => [i - first, was]));
  // the front as it was read, for most of the turns, and as the gyroscope had it
  const votes = [0, 1, 2, 3].map((q) => [...known].filter(([i, { grip }]) => angleBetween(multiply(aroundUp(90 * q), gripQuaternion(grips[i])), gripQuaternion(ALL_GRIPS[grip])) < 1).length);
  const likely = votes.indexOf(Math.max(...votes));
  const costs = [0, 1, 2, 3].map((q) => {
    const read = q === 0 || q === likely ? heldTurns({ track: q ? turned(here, aroundUp(90 * q)) : here, moves: moves.slice(first, last + 1), cross, known: own }) : null;
    return (read?.cost ?? UNFIT) + UNUSUAL * Math.min(1, place / FAR_DOWN) + OTHERWISE * (known.size - votes[q]);
  });
  return { known, costs };
}

function weighed({ track, moves, cross, inside, steps }: Omit<HeldReading, "from" | "to">, turn: Quat, up: Upright | null): Held | null {
  const written = moves.map((m) => m.move);
  /** By step, what it may have been. */
  const told = steps.map((s) => heldByAlgorithm(s.algs, written, s.from, cross)).filter((x) => x.length);
  const known = new Map<number, Told>();
  const reading = { moves, cross, inside };
  let read = heldTurns({ ...reading, track: turned(track, turn) });
  if (!read) return null;
  let quarter = 0;
  if (told.length) {
    // the front, and for each step the algorithm, that fit the readings best
    let least = Infinity;
    const ways = told.map((step) => step.map((way) => fitting(way, turned(track, turn), moves, cross, read!.grips)));
    for (let q = 0; q < 4; q++) {
      const best = ways.map((step) => step.map((way) => ({ known: way.known, cost: way.costs[q] })).reduce((a, b) => (b.cost < a.cost ? b : a)));
      const cost = best.reduce((n, b) => n + b.cost, (up ? OTHER_FRONT : OTHER_FRONT_NOW)[q]);
      if (cost >= least) continue;
      least = cost;
      quarter = q;
      known.clear();
      for (const b of best) for (const [i, was] of b.known) known.set(i, was);
    }
  } else if (up) {
    // pairs and last layers are turned with the right and left side: from front and back only if the front is another one
    const beside = besideFront(read.grips, written, inside);
    if (beside < 1 / MOSTLY) quarter = up.other;
    else if (!up.sure && beside < MOSTLY) return null;
  }
  if (quarter) turn = normalize(multiply(aroundUp(90 * quarter), turn));
  if (quarter || known.size) read = heldTurns({ ...reading, track: turned(track, turn), known })!;
  // (an algorithm made to its end leaves no doubt, however slanted the cube was held)
  return !known.size && read.off > NO_HOLD ? null : { ...recordOf(read, moves), turn };
}
