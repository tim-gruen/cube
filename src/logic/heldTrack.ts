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

import { ALL_GRIPS, GripTracker, IDENTITY_GRIP, conjugate, gripQuaternion, multiply, normalize, rotateGrip, rotateVec, rotationBetween } from "@wodzik/cubecore/bluetooth";
import type { Quat } from "@wodzik/cubecore/bluetooth";
import { type Face, FACE_NORMAL } from "@wodzik/cubecore/core";
import type { RotationRecord } from "../types/solve";
import { type Vec, aroundUp, between, swing, unit, yawOf } from "./gyroHold";
import { GRIP_DWELL_MS, GRIP_MAX_OFF_DEG, type TrackSample } from "./orientationTrack";

const DOWN: Vec = [0, -1, 0];
/** Fewer readings than this say nothing. */
const ENOUGH = 20;
/** Off by no more than this: read as it was recorded. */
const FINE_DEG = 8;
/** Off by more than this, and which side is the front is a guess. */
const TOO_FAR_DEG = 60;
/** The sides this far from a quarter turn: between two holds. */
const HALFWAY_DEG = 38;
/** How much of one mind the readings must be (1: all the same). */
const SAME_UP = 0.75;
const SAME_SIDES = 0.3;
/** A reading arrives this much after the turns made at the same time. */
const LAG_MS = 80;
/** A rotation found again in what was recorded: the cube's own order of turns and readings is the better one. */
const SAME_ROTATION_MS = 400;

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

export type Upright =
  /** Recorded as it was held. */
  | { is: "fine" }
  /** Off, and by how much: `turn` puts it right. */
  | { is: "off"; turn: Quat; deg: number }
  /** What it says about the hold cannot be used. */
  | { is: "unknown" };

/** `from`, `to`: the F2L, on the track's clock. */
export function upright(track: readonly TrackSample[], cross: Face, from: number, to: number): Upright {
  const down = crossDirection(track, cross, from, to);
  if (!down) return { is: "fine" };
  const deg = between(down.mean, DOWN);
  if (down.same < SAME_UP || deg > TOO_FAR_DEG) return { is: "unknown" };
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
  const turn = normalize(multiply(aroundUp(-side), tip));
  if (deg <= FINE_DEG && Math.abs(side) <= FINE_DEG) return { is: "fine" };
  if (Math.abs(side) > HALFWAY_DEG || Math.hypot(c, s) / n < SAME_SIDES) return { is: "unknown" };
  return { is: "off", turn, deg: Math.max(deg, Math.abs(side)) };
}

export const turned = (track: readonly TrackSample[], turn: Quat): TrackSample[] => track.map(({ t, q }) => ({ t, q: normalize(multiply(turn, q)) }));

/** The rotations of a track, as cubecore's GripRecorder would have seen them; `known`: those recorded. Null: no hold in it. */
export function rotationsOf(track: readonly TrackSample[], moves: readonly { relativeMs: number }[], known: readonly RotationRecord[] = []): { startRotation: string; rotations: RotationRecord[] } | null {
  const tracker = new GripTracker(GRIP_MAX_OFF_DEG, GRIP_DWELL_MS);
  let startRotation: string | null = null;
  const rotations: RotationRecord[] = [];
  const left = [...known];
  for (const { t, q } of track) {
    const change = tracker.update(q, t);
    if (startRotation === null && tracker.grip) startRotation = rotationBetween(IDENTITY_GRIP, tracker.grip);
    if (!change) continue;
    const same = left.findIndex((r) => r.move === change.rotation && Math.abs(r.t - change.at) <= SAME_ROTATION_MS);
    if (same >= 0) {
      rotations.push(left[same]);
      left.splice(0, same + 1);
    } else rotations.push({ after: moves.filter((m) => m.relativeMs <= change.at - LAG_MS).length, t: Math.round(change.at), move: change.rotation });
  }
  // a rotation before the first turn is how it was picked up, one after the last turn is nobody's
  let first = startRotation;
  const inside: RotationRecord[] = [];
  let after = 0;
  for (const r of rotations) {
    after = Math.max(after, r.after);
    if (after === 0) first = rotationBetween(IDENTITY_GRIP, rotateGrip(IDENTITY_GRIP, `${first} ${r.move}`));
    else if (after < moves.length) inside.push({ ...r, after });
  }
  return first === null ? null : { startRotation: first, rotations: inside };
}
