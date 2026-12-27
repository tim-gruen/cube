/**
 * Cube rotations in the time budget (gyroscope solves only — a solve with
 * `startRotation` / `rotations` and an orientation track).
 *
 * - rotationSpans: each recorded rotation (record.rotations, cubecore
 *   GripRecorder — what the move lists show) with the stretch of time it
 *   took, from the orientation track: its grip change (logic/orientationTrack
 *   tiltsAndRotations, within MATCH_MS, the same rotation) ends where the new
 *   grip is reached; it starts where the cube had covered less than
 *   START_SHARE of the way there (not the grip change's own `rotationStart`,
 *   the last moment at the old grip's rest: a cube held tilted for a while
 *   would make a quarter turn last seconds). A rotation the track did not
 *   see keeps no time: still counted, it costs nothing.
 * - isRegrip: only y / y' / y2 count as regrips (rotation time); an x or z is
 *   part of an algorithm (OLL / PLL: R' F … x …) or a pick-up, and stays
 *   where it was.
 *
 * computeFacts (facts.ts) carves the regrips of the cross and F2L out of
 * the waiting: of the gap a regrip ended in (between the move before it and
 * the move after), the time it overlaps — at most that gap's waiting (the
 * gap minus TURN_ALLOWANCE_MS; none in a mistake's gap) — moves from its
 * pause category to "rotation". Turning is never
 * touched (a regrip quicker than the turn allowance is free, as it was), so
 * turning + mistakes + Σ idle = solve time still holds, nothing counted
 * twice. Per unit the rotation time stays inside Look / Pause (the unit
 * partition is unchanged): `unitRotations` reads it back from
 * SolveFacts.rotation.
 *
 * Pure.
 */

import { type HeldGrip, type TrackSample, angleBetween } from "../orientationTrack";
import type { RotationRecord } from "../../types/solve";
import { isRead, regripsIn } from "../heldTurns";
import type { SolveFacts } from "./types";

/** One recorded rotation and the time it took (fromMs = toMs: the track did not see it). */
export interface RotationSpan {
  /** "y", "y'", "x y"… */
  move: string;
  /** Left the grip before (ms after the timer start). */
  fromMs: number;
  /** The new grip reached. */
  toMs: number;
  /** Raw moves before it (RotationRecord.after). */
  after: number;
}

/** A recorded rotation and a grip change of the track are one when this close (ms; the live recorder and the track's tracker see the same readings, at different rates). */
export const MATCH_MS = 400;
/** A rotation starts where the cube has covered more than this share of its turn. */
export const START_SHARE = 0.15;

/** When the turn into grip change `g` really started: the last sample still within START_SHARE of the way (not before `rotationStart`). */
function turnStart(track: readonly TrackSample[], g: HeldGrip): number {
  const end = track.find((x) => x.t >= g.start)?.q;
  const atRest = [...track].reverse().find((x) => x.t <= g.rotationStart)?.q;
  if (!end || !atRest) return g.rotationStart;
  const total = angleBetween(atRest, end);
  for (let k = track.length - 1; k >= 0; k--) {
    const x = track[k];
    if (x.t > g.start) continue;
    if (x.t <= g.rotationStart) break;
    if (angleBetween(x.q, end) >= (1 - START_SHARE) * total) return x.t;
  }
  return g.rotationStart;
}

/** A regrip: only y turns (y, y', y2, "y y"). */
export const isRegrip = (move: string): boolean => {
  const parts = move.trim().split(/\s+/).filter(Boolean);
  return parts.length > 0 && parts.every((m) => /^y['2]?$/.test(m));
};

/** Read from the track by logic/heldTurns: each took as long as it says, and what a two-layer turn did to the core is none. */
export const regripSpans = (rotations: readonly RotationRecord[]): RotationSpan[] =>
  regripsIn(rotations).map((r) => ({ move: r.move, fromMs: Math.max(0, r.t - (r.ms ?? 0)), toMs: r.t, after: r.after }));

/** The recorded rotations with their durations from the track (`grips`: its tiltsAndRotations; `grips[0]` is the pick-up, never a rotation). */
export function rotationSpans(rotations: readonly RotationRecord[], grips: readonly HeldGrip[], track: readonly TrackSample[] = []): RotationSpan[] {
  if (isRead(rotations)) return regripSpans(rotations);
  const changes = grips.slice(1);
  const used = new Set<number>();
  return rotations.map((r) => {
    let best = -1;
    let bestD = Infinity;
    changes.forEach((g, k) => {
      const d = Math.abs(g.start - r.t);
      if (!used.has(k) && g.rotation === r.move && d <= MATCH_MS && d < bestD) {
        best = k;
        bestD = d;
      }
    });
    if (best < 0) return { move: r.move, fromMs: r.t, toMs: r.t, after: r.after };
    used.add(best);
    const g = changes[best];
    // on the recorder's clock: the grip's stretch, ending where the recorder saw it
    const dur = Math.max(0, g.start - (track.length ? turnStart(track, g) : g.rotationStart));
    return { move: r.move, fromMs: Math.max(0, r.t - dur), toMs: r.t, after: r.after };
  });
}

export interface UnitRotations {
  /** Regrips counted in the unit. */
  count: number;
  /** How long they took (turning the cube: their spans summed). */
  rotatingMs: number;
  /** Their waiting (the budget's "rotation" share of this unit; the rest of a regrip overlapped turning). */
  ms: number;
  /** Before the unit's first move … */
  before: NonNullable<SolveFacts["rotation"]>["list"];
  /** … and between its moves. */
  inside: NonNullable<SolveFacts["rotation"]>["list"];
}

/** A unit's regrips (null: the solve has no rotation data). */
export function unitRotations(f: Pick<SolveFacts, "rotation">, unit: string): UnitRotations | null {
  if (!f.rotation) return null;
  const list = f.rotation.list.filter((r) => r.unit === unit);
  return { count: list.length, rotatingMs: list.reduce((a, r) => a + r.toMs - r.fromMs, 0), ms: list.reduce((a, r) => a + r.ms, 0), before: list.filter((r) => r.before), inside: list.filter((r) => !r.before) };
}
