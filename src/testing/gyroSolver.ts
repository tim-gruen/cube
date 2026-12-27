/**
 * A solver with a GAN cube, as its gyroscope sees it: 11 readings a second of
 * the cube's orientation against gravity, with a yaw that drifts. The solver
 * scrambles white up, turns the cube over, looks at it from all sides, makes the
 * first turns while still tilting it, works with the top leaned towards
 * themselves, regrips with y turns, and puts the cube down between solves.
 *
 * For the tests of the hold (logic/gyroHold): each reading comes with how the
 * cube was really held then.
 */

import { type Grip, type Quat, gripOf, gripQuaternion, multiply, normalize, rotateGrip, rotationBetween } from "@wodzik/cubecore/bluetooth";
import { slerp } from "../logic/orientationTrack";

const RAD = Math.PI / 180;
const about = (x: number, y: number, z: number, deg: number): Quat => {
  const l = Math.hypot(x, y, z) || 1;
  const s = Math.sin((deg * RAD) / 2) / l;
  return { x: x * s, y: y * s, z: z * s, w: Math.cos((deg * RAD) / 2) };
};
const mul = (...qs: Quat[]) => normalize(qs.reduce(multiply));

export type Part = "scramble" | "over" | "look" | "cross" | "f2l" | "last" | "table";
export interface Reading {
  /** Ms since the beginning. */
  t: number;
  raw: Quat;
  /** How it is really held; null: lying, or on its way. */
  grip: Grip | null;
  part: Part;
  /** A turn is made with this reading. */
  turn: boolean;
  solve: number;
}

export interface Solver {
  solves: number;
  /** Degrees a minute the yaw wanders. */
  drift: number;
  /** How far the top is leaned towards the solver. */
  lean: number;
  seed?: number;
  /** The way from the cube's own world (z up, gravity) to one that is turned: a cube whose vertical is not gravity. */
  world?: Quat;
}

export function* gyroSolver({ solves, drift, lean, seed = 1, world }: Solver): Generator<Reading> {
  let s = seed;
  const random = () => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
  const spread = (by: number) => (random() + random() - 1) * by;
  const DT = 90;
  let t = 0;
  let wander = random() * 360;
  let q = gripQuaternion(gripOf("U", "F"));
  let solve = 0;
  const wobble = [random() * 9, random() * 9, random() * 9];
  let turnIn = 0;

  const read = (grip: Grip | null, part: Part, turning: boolean, still: boolean): Reading => {
    t += DT;
    wander += (drift * DT) / 60_000;
    const tremor = still ? about(0, 1, 0, 0) : about(Math.sin(t / 210 + wobble[0]), Math.sin(t / 330 + wobble[1]), Math.sin(t / 270 + wobble[2]), 4 + 3 * Math.sin(t / 700));
    const m = mul(...(world ? [world] : []), about(0, 1, 0, wander), tremor, q);
    let turn = false;
    if (turning && (turnIn -= DT) <= 0) {
      turn = true;
      turnIn = 120 + random() * 350;
    }
    return { t, raw: { x: m.x, y: -m.z, z: m.y, w: m.w }, grip, part, turn, solve };
  };
  /** To another pose within `ms`, then there for `stay`. */
  function* pose(to: Quat, ms: number, stay: number, grip: Grip | null, part: Part, turning: boolean, still = false): Generator<Reading> {
    const from = q;
    for (let k = DT; k <= ms; k += DT) {
      q = slerp(from, to, k / ms);
      yield read(null, part, false, false);
    }
    q = to;
    for (let k = 0; k < stay; k += DT) yield read(grip, part, turning, still);
  }
  /** Held in `grip`, leaned as a hand does it. */
  const held = (grip: Grip, more = 0) => mul(about(0, 1, 0, spread(10)), about(1, 0, 0, lean + spread(8)), about(0, 0, 1, spread(8)), about(spread(1), spread(1), spread(1), more), gripQuaternion(grip));

  for (solve = 0; solve < solves; solve++) {
    let grip = gripOf("U", "F");
    for (let k = 0; k < 4; k++) yield* pose(held(grip), 300, 1700, grip, "scramble", true);
    yield* pose(held(grip), 100, 100, grip, "over", false);
    grip = rotateGrip(grip, random() < 0.5 ? "z2" : random() < 0.5 ? "x2" : "z2 y");
    for (let k = 0; k < 3; k++) yield* pose(held(grip, spread(70)), 500, 1500, null, "look", false);
    // the first turns while it is still on its way from the looking
    yield* pose(held(grip, 5 + random() * 25), 300, 500, null, "cross", true);
    yield* pose(held(grip), 400, 1500, grip, "cross", true);
    for (let pair = 0; pair < 4; pair++) {
      if (random() < 0.7) grip = rotateGrip(grip, ["y", "y'", "y2"][Math.floor(random() * 3)]);
      yield* pose(held(grip), 350, 2300, grip, "f2l", true);
    }
    yield* pose(held(grip), 200, 3500, grip, "last", true);
    yield* pose(mul(about(0, 1, 0, random() * 360), gripQuaternion(rotateGrip(grip, random() < 0.5 ? "x2" : ""))), 600, 10_000 + random() * 50_000, null, "table", false, true);
  }
}

/** The rotations between the holds of an F2L, as they were really made. */
export function madeRotations(readings: readonly Reading[], before: Grip | null): string[] {
  const out: string[] = [];
  let last = before;
  for (const r of readings) {
    if (!r.grip) continue;
    if (last && last.id !== r.grip.id) out.push(rotationBetween(last, r.grip));
    last = r.grip;
  }
  return out;
}
