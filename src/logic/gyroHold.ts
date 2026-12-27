/**
 * From a cube's gyroscope readings to how it is held, without ever losing what
 * is up. It takes the place of cubecore's GyroCalibrator in a session
 * (services/gyroOrientation).
 *
 * Why not cubecore's: that one keeps a single rotation between the cube's world
 * and the picture, and "align" takes the reading of one moment to be exactly
 * the nearest hold. A gyroscope only loses its way around the vertical, but a
 * cube is tilted and moving at the first turn of a solve, so each solve shifted
 * what is "up" by 20 to 35 degrees. From there on many readings were no hold at
 * all, and whole rotations went unseen.
 *
 * Here three things are kept apart:
 *   vertical  where up is in the readings: gravity. Taken as the axis the cubes
 *             give (the reading's z), but not trusted blindly: what a solve
 *             proves (`crossWasDown`) replaces it for a cube that does it differently.
 *   yaw       which way the solver sits. It drifts, and is led back slowly and
 *             only while turns are being made in a settled hold; a cube that
 *             lies still is not turned at all, so what it reports there is drift.
 *   lean      how the solver tilts the cube while working. Learned as slowly,
 *             and limited: a hold is read from how it is usually held, not from the square one.
 * None of them jumps while turns are made.
 *
 * Pure but for the clock that is handed in.
 */

import { ALL_GRIPS, GAN_AXES, IDENTITY, conjugate, gripQuaternion, multiply, normalize, readGrip, rotateVec } from "@wodzik/cubecore/bluetooth";
import type { Grip, Quat } from "@wodzik/cubecore/bluetooth";
import { type Face, FACE_NORMAL } from "@wodzik/cubecore/core";

export type Vec = readonly [number, number, number];
export const UP: Vec = [0, 1, 0];
const RAD = Math.PI / 180;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (v: Vec): Vec => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const between = (a: Vec, b: Vec): number => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / RAD;
/** The shortest rotation that takes direction `a` to `b` (opposite ones: a half turn around z, as z2). */
export function swing(a: Vec, b: Vec): Quat {
  const w = 1 + dot(a, b);
  if (w < 1e-6) return { x: 0, y: 0, z: 1, w: 0 };
  return normalize({ x: a[1] * b[2] - a[2] * b[1], y: a[2] * b[0] - a[0] * b[2], z: a[0] * b[1] - a[1] * b[0], w });
}
export const aroundUp = (deg: number): Quat => ({ x: 0, y: Math.sin((deg * RAD) / 2), z: 0, w: Math.cos((deg * RAD) / 2) });
/** How far `q` turns around the vertical, in degrees from -180 to 180. */
export function yawOf(q: Quat): number {
  const deg = (2 * Math.atan2(q.y, q.w)) / RAD;
  return deg > 180 ? deg - 360 : deg <= -180 ? deg + 360 : deg;
}
const angle = (a: Quat, b: Quat) => (2 * Math.acos(Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w)))) / RAD;
const turn = (q: Quat, v: Vec): Vec => rotateVec(q, [v[0], v[1], v[2]]);
const chain = (...qs: Quat[]) => normalize(qs.reduce(multiply));
const TOPS = Object.keys(FACE_NORMAL) as Face[];
const normal = (f: Face) => FACE_NORMAL[f] as unknown as Vec;

/** Further than this a cube is not tilted but held another way up. */
const LEAN_MAX = 45;
/** A hold is settled when the cube turns slower than this (degrees a second) ... */
const SETTLED_SPEED = 60;
/** ... for this long. */
const SETTLED_MS = 200;
/** In the hands for certain: this long after a turn. */
const TURNED_MS = 1500;
/** Yaw and lean go this share of what is missing a second, and no faster than this (degrees a second). */
const PULL = 0.12;
const PULL_MAX = 2;
/** At first, nothing being known of how this solver holds it, the mean of the first seconds of turning, and quicker. */
const FIRST_S = 10;
const FIRST_PULL_MAX = 8;
/** Only a reading this close to a hold says anything about it. */
const NEAR = 35;
/** Lying still: less than this within STILL_LOOK, for STILL_MS. */
const STILL_DEG = 0.5;
const STILL_LOOK = 1000;
const STILL_MS = 3000;
/** A gap this short is a lost connection, not a cube that slept: its gyroscope went on. */
const SAME_RUN_MS = 10_000;

/** What outlives a connection (a cube falls asleep, or gets out of reach). */
export interface KnownHold {
  vertical: Vec;
  proofs: number;
  yaw: number;
  lean: Vec;
  /** How it was held last, and when. */
  grip: Grip;
  at: number;
  sure: boolean;
}

export class HoldCalibrator {
  private axes: (q: Quat) => Quat;
  private raw: Quat | null = null;
  private vertical: Vec = UP;
  /** Solves in which the reading's own vertical was right. */
  private proofs = 0;
  private yaw = 0;
  private lean: Vec = UP;
  /** The picture it was shown in, until the first reading. */
  private waiting: { shown: Quat; told: boolean } | null = null;
  private known: KnownHold | null = null;
  private started = false;
  /** The front is known, not only guessed. */
  sure = false;

  private last: { q: Quat; t: number } | null = null;
  private slowSince: number | null = null;
  private turnedAt = -Infinity;
  /** Seconds of turning that yaw and lean are made from. */
  private worked = 0;
  private look: { q: Quat; t: number } | null = null;
  private stillSince: number | null = null;

  constructor(
    private readonly clock: () => number,
    axes: (q: Quat) => Quat = GAN_AXES
  ) {
    this.axes = axes;
  }

  // ─── as cubecore's GyroCalibrator ───

  /** A reading of the cube → the orientation to show. */
  orientation(raw: Quat): Quat {
    this.raw = raw;
    const q = this.reading()!;
    if (!this.started) {
      this.started = true;
      if (this.waiting) this.begin(this.waiting.shown, this.waiting.told);
      else if (this.known) this.resume(this.known);
      else this.begin(IDENTITY, false, false);
      this.waiting = null;
    }
    this.follow(q, this.clock());
    return this.current!;
  }
  get current(): Quat | null {
    const q = this.reading();
    return q && this.show(q);
  }
  get lastRaw(): Quat | null {
    return this.raw;
  }
  /** Said by the user: held exactly as `shown` now. */
  calibrate(shown: Quat = IDENTITY): void {
    if (this.raw) this.begin(shown, true);
    else this.waiting = { shown, told: true };
    this.sure = true;
  }
  /** The nearest hold is not how the cube is held: nothing is taken from one moment. */
  align(): void {}
  setAxes(axes: (q: Quat) => Quat): void {
    this.axes = axes;
    this.last = null;
    this.look = null;
  }
  reset(): void {
    Object.assign(this, { raw: null, vertical: UP, proofs: 0, yaw: 0, lean: UP, waiting: null, known: null, started: false, sure: false, last: null, slowSince: null, turnedAt: -Infinity, worked: 0, look: null, stillSince: null });
  }

  // ─── what is known from elsewhere ───

  /** A turn was made: the cube is in the hands. */
  turned(): void {
    this.turnedAt = this.clock();
  }

  /** It is first shown as `shown`: from there, if nothing better is known. */
  startAs(shown: Quat): void {
    if (this.sure || this.known) return;
    if (this.raw) this.begin(shown, false);
    else this.waiting = { shown, told: false };
  }

  /**
   * Its scramble was just turned in the hold `shown`: that tells the front. Not
   * what is up, gravity does: turned over already, this says nothing. True: the
   * front was another one and is put right.
   */
  scrambledAs(shown: Quat): boolean {
    const now = this.current;
    if (!now || between(turn(now, turn(conjugate(shown), UP)), UP) > NEAR) return false;
    const right = Math.abs(yawOf(multiply(shown, conjugate(now)))) <= 45;
    if (!right) this.begin(shown, false);
    this.sure = true;
    return !right;
  }

  /**
   * The F2L of a finished cross was done with the cross pointing to `mean` (in
   * the orientation shown): it was down. Told after the solve, so nothing moves
   * while turns are made. True: up was wrong and is put right.
   */
  crossWasDown(mean: Vec): boolean {
    if (!this.raw) return false;
    const up = unit([-mean[0], -mean[1], -mean[2]]);
    const world = unit(turn(conjugate(this.basis()), up));
    if (between(world, UP) <= LEAN_MAX) {
      this.proofs++;
      const wrong = this.vertical !== UP;
      if (wrong) this.verticalIs(UP);
      const held = unit(turn(multiply(aroundUp(this.yaw), swing(this.vertical, UP)), world));
      if (between(this.lean, held) > 20) this.lean = held;
      return wrong;
    }
    // this cube's own vertical was right before: held another way this once
    if (this.proofs > 1 || between(world, this.vertical) <= LEAN_MAX) return false;
    this.proofs = 0;
    this.lean = UP;
    this.verticalIs(world);
    return true;
  }

  /** What to go on from when this cube is connected again. */
  keep(): KnownHold | null {
    const q = this.current;
    return q && { vertical: this.vertical, proofs: this.proofs, yaw: this.yaw, lean: this.lean, grip: readGrip(q).grip, at: this.last?.t ?? this.clock(), sure: this.sure };
  }
  /** The same cube, connected again: before its first reading. */
  goOnFrom(known: KnownHold): void {
    if (!this.started) this.known = known;
  }

  // ─── ───

  private reading(): Quat | null {
    return this.raw && normalize(this.axes(this.raw));
  }
  /** From the cube's world to the picture. */
  private basis(): Quat {
    return chain(swing(this.lean, UP), aroundUp(this.yaw), swing(this.vertical, UP));
  }
  private show(q: Quat): Quat {
    return normalize(multiply(this.basis(), q));
  }
  /** Another vertical, the front as near as it can be to where it was. */
  private verticalIs(v: Vec): void {
    const q = this.reading()!;
    const before = this.show(q);
    this.vertical = v;
    this.yaw = 0;
    this.yaw = yawOf(multiply(before, conjugate(this.show(q))));
  }

  /** Start from `shown`. `told`: by the user, who is right even against gravity; `front`: the picture says something about the front. */
  private begin(shown: Quat, told: boolean, front = true): void {
    const q = this.reading()!;
    let level = chain(swing(this.vertical, UP), q);
    let to = multiply(shown, conjugate(level));
    let up = turn(conjugate(to), UP);
    const upright = between(up, UP) <= LEAN_MAX;
    if (!upright && told) {
      this.vertical = unit(turn(multiply(q, conjugate(shown)), UP));
      this.proofs = 0;
      level = chain(swing(this.vertical, UP), q);
      to = multiply(shown, conjugate(level));
      up = turn(conjugate(to), UP);
    } else if (!upright) {
      // another face is up: the same front if it can be, else the same right side
      const grip = readGrip(shown).grip;
      const top = topOf(level);
      const same = ALL_GRIPS.find((g) => g.face.U === top && g.face.F === grip.face.F) ?? ALL_GRIPS.find((g) => g.face.U === top && g.face.R === grip.face.R)!;
      to = multiply(gripQuaternion(same), conjugate(level));
      up = turn(conjugate(to), UP);
    }
    this.yaw = yawOf(to);
    this.lean = between(up, UP) <= LEAN_MAX ? unit(turn(aroundUp(this.yaw), up)) : UP;
    this.worked = 0;
    this.sure = told || (front && upright);
  }

  private resume(k: KnownHold): void {
    this.vertical = k.vertical;
    this.proofs = k.proofs;
    this.lean = k.lean;
    this.yaw = k.yaw;
    this.worked = FIRST_S;
    const q = this.reading()!;
    const short = this.clock() - k.at <= SAME_RUN_MS;
    // Its gyroscope went on: everything still holds. After a sleep it starts anew, and only gravity is left:
    // most likely it is taken up as it was put down. The next scramble says for certain.
    if (short) {
      this.sure = k.sure;
      return;
    }
    const top = topOf(chain(swing(this.vertical, UP), q));
    if (top === k.grip.face.U) this.yaw += yawOf(multiply(gripQuaternion(k.grip), conjugate(this.show(q))));
    this.sure = false;
  }

  /** Drift out, a little at a time. */
  private follow(q: Quat, t: number): void {
    const last = this.last;
    this.last = { q, t };
    if (!last || t <= last.t) return;
    const dt = Math.min(0.25, (t - last.t) / 1000);

    if (!this.look || t - this.look.t >= STILL_LOOK) {
      if (this.look && angle(this.look.q, q) > STILL_DEG) this.stillSince = null;
      this.look = { q, t };
      this.stillSince ??= t;
    } else if (angle(this.look.q, q) > STILL_DEG) {
      this.stillSince = null;
      this.look = { q, t };
    }
    if (this.stillSince !== null && t - this.stillSince >= STILL_MS) {
      const level = swing(this.vertical, UP);
      this.yaw -= yawOf(chain(level, q, conjugate(last.q), conjugate(level)));
      return;
    }

    if (angle(last.q, q) / Math.max(0.001, (t - last.t) / 1000) > SETTLED_SPEED) this.slowSince = null;
    else this.slowSince ??= last.t;
    if (t - this.turnedAt > TURNED_MS || this.slowSince === null || t - this.slowSince < SETTLED_MS) return;
    const now = this.show(q);
    const { grip, offDeg } = readGrip(now);
    if (offDeg > NEAR) return;
    this.worked += dt;
    const pull = Math.max(PULL, 1 / (2 + this.worked));
    const most = this.worked < FIRST_S ? FIRST_PULL_MAX : PULL_MAX;
    const off = yawOf(multiply(gripQuaternion(grip), conjugate(now)));
    this.yaw += Math.max(-most, Math.min(most, off * pull)) * dt;
    const up = turn(chain(aroundUp(this.yaw), swing(this.vertical, UP), q), normal(grip.face.U as Face));
    const far = between(this.lean, up);
    if (far < 0.01) return;
    const share = (Math.min(most, far * pull) * dt) / far;
    const next = unit([this.lean[0] + (up[0] - this.lean[0]) * share, this.lean[1] + (up[1] - this.lean[1]) * share, this.lean[2] + (up[2] - this.lean[2]) * share]);
    if (between(next, UP) <= LEAN_MAX) this.lean = next;
  }
}

/** The face that is up. */
function topOf(q: Quat): Face {
  let best: Face = "U";
  let most = -2;
  for (const f of TOPS) {
    const y = turn(q, normal(f))[1];
    if (y > most) [best, most] = [f, y];
  }
  return best;
}
