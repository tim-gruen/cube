/**
 * A solve's orientation track: the smart cube's calibrated gyro orientation
 * (the session's — identity = white top, green front; the frame of
 * GripRecorder and CubeRenderer.setOrientation), sampled from the timer
 * start to the end of the solve. Recorded when counting rotations is on
 * (services/orientationTracks keeps them, off the solves' localStorage blob),
 * so a solve can be read back later in more detail than its rotations:
 * a y held while turning vs. a quick look at the back of the cube, the time
 * spent regripping before each F2L pair, the front face from the moves.
 *
 * - TrackSampler: the live side — downsamples the gyro's readings to at
 *   most one every MIN_SAMPLE_INTERVAL_MS (a plain array, no React state).
 * - encodeTrack / decodeTrack: the stored form. Times in whole ms (from the
 *   timer start, as record.moves[].relativeMs), the quaternion's four
 *   components quantized to 1/Q_SCALE (sign kept continuous: q and −q are
 *   the same orientation), every value delta-coded from the sample before
 *   as a zigzag varint, all base64 — a version byte, the sample count, then
 *   5 varints a sample (~6–8 bytes a sample, ≈2–3 KB for a 20 s solve).
 * - orientationAt: the orientation at any moment (the replay's gyro view) —
 *   the two samples around it, slerped (the cube reports ~10 a second).
 * - tiltsAndRotations: the track cut into held grips (cubecore readGrip /
 *   GripTracker, the rotation from the grip before, when the cube left the
 *   grip before) and tilts — excursions of more than TILT_MIN_DEG from how
 *   the grip was held (the mean orientation while turning in it: solvers
 *   hold the cube tilted, and the gyro's yaw drifts) that come back to it.
 *   A held grip with no moves whose next rotation undoes it is a look
 *   around too (a big one, held): the caller can tell from `moves`.
 *
 * PURE FUNCTIONS (and a plain class).
 */

import { GripTracker, gripLabel, gripQuaternion, type Grip, type Quat } from "@wodzik/cubecore/bluetooth";

export interface TrackSample {
  /** Ms after the timer started (as record.moves[].relativeMs). */
  t: number;
  q: Quat;
}

/** At most one sample this often (≈20 Hz); the cube may report faster. */
export const MIN_SAMPLE_INTERVAL_MS = 50;
/** Quaternion components are kept in steps of 1 / Q_SCALE (≈0.014° — far below the gyro's noise). */
export const Q_SCALE = 4096;
const FORMAT_VERSION = 1;

// ─── Live sampling ───

/** Collects a solve's readings, downsampled; `samples` is the track so far. */
export class TrackSampler {
  readonly samples: TrackSample[] = [];
  private lastKept = -Infinity;
  constructor(private readonly minIntervalMs = MIN_SAMPLE_INTERVAL_MS) {}

  /** A reading at `t` (ms after the timer start). Kept if far enough from the last kept one. */
  push(t: number, q: Quat): void {
    if (t - this.lastKept < this.minIntervalMs) return;
    this.lastKept = t;
    this.samples.push({ t, q: { x: q.x, y: q.y, z: q.z, w: q.w } });
  }

  /** The samples up to `endMs` (the solve's end; readings that came in after it dropped). */
  until(endMs: number): TrackSample[] {
    return this.samples.filter((s) => s.t <= endMs);
  }
}

// ─── Encoding ───

const zigzag = (n: number) => (n >= 0 ? n * 2 : -n * 2 - 1);
const unzigzag = (n: number) => (n % 2 === 0 ? n / 2 : -(n + 1) / 2);

function writeVarint(out: number[], value: number): void {
  let v = zigzag(value);
  while (v >= 0x80) {
    out.push((v % 0x80) | 0x80);
    v = Math.floor(v / 0x80);
  }
  out.push(v);
}

function readVarint(bytes: Uint8Array, pos: { i: number }): number {
  let v = 0;
  let mul = 1;
  for (;;) {
    if (pos.i >= bytes.length) throw new Error("orientation track: truncated");
    const b = bytes[pos.i++];
    v += (b & 0x7f) * mul;
    if (b < 0x80) return unzigzag(v);
    mul *= 0x80;
  }
}

const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** The stored form of a track (base64). */
export function encodeTrack(samples: readonly TrackSample[]): string {
  const out: number[] = [FORMAT_VERSION];
  writeVarint(out, samples.length);
  let prev = [0, 0, 0, 0, 0];
  let prevQ: Quat | null = null;
  for (const { t, q } of samples) {
    // q and −q are one orientation: keep the sign that is closest to the sample before (small deltas).
    const flip: boolean = prevQ !== null && q.x * prevQ.x + q.y * prevQ.y + q.z * prevQ.z + q.w * prevQ.w < 0;
    const s = flip ? -1 : 1;
    const cur = [Math.round(t), Math.round(s * q.x * Q_SCALE), Math.round(s * q.y * Q_SCALE), Math.round(s * q.z * Q_SCALE), Math.round(s * q.w * Q_SCALE)];
    for (let k = 0; k < 5; k++) writeVarint(out, cur[k] - prev[k]);
    prev = cur;
    prevQ = flip ? { x: -q.x, y: -q.y, z: -q.z, w: -q.w } : q;
  }
  return toBase64(Uint8Array.from(out));
}

/** A stored track back (normalized quaternions); throws on a malformed or newer one. */
export function decodeTrack(encoded: string): TrackSample[] {
  const bytes = fromBase64(encoded);
  if (bytes[0] !== FORMAT_VERSION) throw new Error(`orientation track: unknown version ${bytes[0]}`);
  const pos = { i: 1 };
  const count = readVarint(bytes, pos);
  const out: TrackSample[] = [];
  const cur = [0, 0, 0, 0, 0];
  for (let n = 0; n < count; n++) {
    for (let k = 0; k < 5; k++) cur[k] += readVarint(bytes, pos);
    const [t, x, y, z, w] = cur;
    const len = Math.hypot(x, y, z, w) || 1;
    out.push({ t, q: { x: x / len, y: y / len, z: z / len, w: w / len } });
  }
  return out;
}

// ─── Playback ───

/** Spherical interpolation from `a` (u = 0) to `b` (u = 1), the short way round. */
export function slerp(a: Quat, b: Quat, u: number): Quat {
  let dot = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  const s = dot < 0 ? -1 : 1; // q and −q are the same orientation
  dot *= s;
  let ka: number, kb: number;
  if (dot > 0.9995) {
    ka = 1 - u;
    kb = u;
  } else {
    const th = Math.acos(Math.min(1, dot));
    const sin = Math.sin(th);
    ka = Math.sin((1 - u) * th) / sin;
    kb = Math.sin(u * th) / sin;
  }
  const x = ka * a.x + kb * s * b.x, y = ka * a.y + kb * s * b.y, z = ka * a.z + kb * s * b.z, w = ka * a.w + kb * s * b.w;
  const len = Math.hypot(x, y, z, w) || 1;
  return { x: x / len, y: y / len, z: z / len, w: w / len };
}

/** The orientation at `t` (ms after the timer start): before the first sample its, after the last its; null for an empty track. */
export function orientationAt(track: readonly TrackSample[], t: number): Quat | null {
  if (track.length === 0) return null;
  if (t <= track[0].t) return track[0].q;
  const last = track[track.length - 1];
  if (t >= last.t) return last.q;
  let lo = 0;
  let hi = track.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (track[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = track[lo];
  const b = track[hi];
  return b.t > a.t ? slerp(a.q, b.q, (t - a.t) / (b.t - a.t)) : b.q;
}

// ─── Analysis ───

/** A grip counts once held within this many degrees of it … (cubecore GripRecorder's default) */
export const GRIP_MAX_OFF_DEG = 35;
/** … for this long (ms). */
export const GRIP_DWELL_MS = 150;
/** An excursion from the grip held is a tilt once it goes further than this (degrees) … */
export const TILT_MIN_DEG = 20;
/** … and it is over (and started) where the cube is within this of the grip. */
export const TILT_RETURN_DEG = 12;

/** Angle (degrees) between two orientations. */
export function angleBetween(a: Quat, b: Quat): number {
  const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return (2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI;
}

export interface HeldGrip {
  grip: Grip;
  /** "U/F": physical top / front face (cubecore gripLabel). */
  label: string;
  /** The rotation from the grip before ("" for the first). */
  rotation: string;
  /** When the cube left the grip before (the rotation's start; = `start` for the first). */
  rotationStart: number;
  /** When this grip was first reached. */
  start: number;
  /** When the next grip was first reached (or the track's end). */
  end: number;
  /** Moves made from `start` to `end`. */
  moves: number;
}

export interface Tilt {
  /** The grip held, which the tilt came back to. */
  label: string;
  /** Left the grip (last sample within TILT_RETURN_DEG) … */
  start: number;
  /** … back (first sample within TILT_RETURN_DEG again). */
  end: number;
  /** The furthest from the grip (degrees), and when. */
  maxDeg: number;
  peakT: number;
  /** Moves made from `start` to `end`. */
  moves: number;
}

/** Moves within this of a sample count as "turning" then (the hold the cube is worked in — see restOrientation). */
export const TURNING_WINDOW_MS = 150;

/** The mean of orientations (signs aligned to `ref`); null for none. */
function meanQuat(qs: readonly Quat[], ref: Quat): Quat | null {
  if (qs.length === 0) return null;
  let x = 0, y = 0, z = 0, w = 0;
  for (const q of qs) {
    const s = q.x * ref.x + q.y * ref.y + q.z * ref.z + q.w * ref.w < 0 ? -1 : 1;
    x += s * q.x;
    y += s * q.y;
    z += s * q.z;
    w += s * q.w;
  }
  const len = Math.hypot(x, y, z, w) || 1;
  return { x: x / len, y: y / len, z: z / len, w: w / len };
}

/**
 * How the cube actually sits in a grip: solvers hold it tilted (top towards
 * them), and the gyro's yaw drifts — so not the grip's exact orientation but
 * the mean of the grip's samples taken while turning (else all its samples,
 * else the exact one).
 */
function restOrientation(samples: readonly TrackSample[], grip: Grip, times: readonly number[]): Quat {
  const exact = gripQuaternion(grip);
  const near = (q: Quat) => angleBetween(q, exact) <= GRIP_MAX_OFF_DEG;
  const turning = samples.filter((s) => near(s.q) && times.some((t) => Math.abs(t - s.t) <= TURNING_WINDOW_MS)).map((s) => s.q);
  return meanQuat(turning, exact) ?? meanQuat(samples.filter((s) => near(s.q)).map((s) => s.q), exact) ?? exact;
}

const countIn = (times: readonly number[], from: number, to: number, inclusiveEnd: boolean) =>
  times.filter((t) => t >= from && (inclusiveEnd ? t <= to : t < to)).length;

/**
 * The track as held grips and tilts. `moves`: the solve's moves with their
 * times on the track's clock (record.moves — relativeMs).
 */
export function tiltsAndRotations(track: readonly TrackSample[], moves: readonly { relativeMs: number }[]): { grips: HeldGrip[]; tilts: Tilt[] } {
  const times = moves.map((m) => m.relativeMs);
  const endT = track.length > 0 ? track[track.length - 1].t : 0;

  // 1. The grips (cubecore GripTracker: held within GRIP_MAX_OFF_DEG for GRIP_DWELL_MS).
  const tracker = new GripTracker(GRIP_MAX_OFF_DEG, GRIP_DWELL_MS);
  const grips: HeldGrip[] = [];
  for (const { t, q } of track) {
    const change = tracker.update(q, t);
    if (grips.length === 0 && tracker.grip) {
      grips.push({ grip: tracker.grip, label: gripLabel(tracker.grip), rotation: "", rotationStart: t, start: t, end: endT, moves: 0 });
    } else if (change) {
      grips[grips.length - 1].end = change.at;
      grips.push({ grip: change.to, label: gripLabel(change.to), rotation: change.rotation, rotationStart: change.at, start: change.at, end: endT, moves: 0 });
    }
  }

  // 2. Each grip's stretch of samples against how it was held: tilts, and where the rotation out of it began.
  const tilts: Tilt[] = [];
  grips.forEach((g, k) => {
    const last = k === grips.length - 1;
    g.moves = countIn(times, g.start, g.end, last);
    const samples = track.filter((s) => s.t >= g.start && (last ? s.t <= g.end : s.t < g.end));
    const home = restOrientation(samples, g.grip, times);
    let lastHomeT = g.start;
    // Still arriving (the rotation into the grip) until first at home.
    let settled = false;
    let away: { start: number; maxDeg: number; peakT: number } | null = null;
    for (const { t, q } of samples) {
      const deg = angleBetween(q, home);
      if (!settled) {
        if (deg > TILT_RETURN_DEG) continue;
        settled = true;
      }
      if (deg <= TILT_RETURN_DEG) {
        if (away && away.maxDeg > TILT_MIN_DEG) {
          tilts.push({ label: g.label, start: away.start, end: t, maxDeg: away.maxDeg, peakT: away.peakT, moves: countIn(times, away.start, t, true) });
        }
        away = null;
        lastHomeT = t;
      } else if (!away) away = { start: lastHomeT, maxDeg: deg, peakT: t };
      else if (deg > away.maxDeg) {
        away.maxDeg = deg;
        away.peakT = t;
      }
    }
    if (!last) grips[k + 1].rotationStart = lastHomeT;
  });
  return { grips, tilts };
}
