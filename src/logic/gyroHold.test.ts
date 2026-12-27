import { describe, expect, test } from "bun:test";
import { type Grip, GripTracker, GyroCalibrator, IDENTITY, type Quat, gripOf, gripQuaternion, multiply, normalize, readGrip, rotationBetween } from "@wodzik/cubecore/bluetooth";
import { type Reading, type Solver, gyroSolver, madeRotations } from "../testing/gyroSolver";
import { HoldCalibrator, type Vec, aroundUp, swing } from "./gyroHold";
import { crossDirection } from "./heldTrack";
import type { TrackSample } from "./orientationTrack";

interface Result {
  /** Of the F2Ls: the share of time in which the hold said was another than the real one. */
  wrong: number;
  /** F2Ls in which that was more than a quarter of the time. */
  lost: number;
  /** F2Ls whose rotations were all seen, and no others. */
  rotations: number;
  /** The fastest the picture went another way than the cube while turns were made (degrees from one reading to the next). */
  jump: number;
  of: number;
}
const off = (a: Quat, b: Quat) => (2 * Math.acos(Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w))) * 180) / Math.PI;
const back = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

/** 40 solves through a calibrator: `today` is what the app did until December 2026. */
function run(solver: Partial<Solver>, today = false, sleepAfter = -1): Result {
  let now = 0;
  const old = new GyroCalibrator();
  let hold = new HoldCalibrator(() => now);
  const solves = solver.solves ?? 40;
  let tracker = new GripTracker();
  let active = false;
  let f2l: { r: Reading; q: Quat; said: number | null }[] = [];
  const out: Result = { wrong: 0, lost: 0, rotations: 0, jump: 0, of: solves };
  let seen: string[] = [];
  /** Really held before the F2L. */
  let held: Grip | null = null;
  let n = 0;
  let wrongN = 0;
  let last: { raw: Quat; q: Quat; part: string } | null = null;
  let scrambling = false;
  const finish = () => {
    if (!f2l.length) return;
    const known = f2l.filter((x) => x.r.grip);
    const bad = known.filter((x) => x.said !== x.r.grip!.id).length;
    wrongN += bad;
    n += known.length;
    if (bad > known.length / 4) out.lost++;
    if (seen.join(" ") === madeRotations(f2l.map((x) => x.r), held).join(" ")) out.rotations++;
    if (!today) {
      const track: TrackSample[] = f2l.map((x) => ({ t: x.r.t, q: x.q }));
      const down = crossDirection(track, "U", -Infinity, Infinity)!;
      if (hold.crossWasDown(down.mean)) tracker = new GripTracker();
    }
    f2l = [];
    seen = [];
  };
  let slept = false;
  let first = true;
  for (const r of gyroSolver({ solves, drift: 6, lean: 25, ...solver })) {
    now = r.t;
    if (r.solve === sleepAfter && r.part === "scramble" && !slept) {
      slept = true;
      const known = hold.keep()!;
      hold = new HoldCalibrator(() => now);
      hold.goOnFrom({ ...known, at: known.at - 60_000 });
      tracker = new GripTracker();
      last = null;
    }
    if (r.part === "over" && scrambling && !today) if (hold.scrambledAs(IDENTITY)) tracker = new GripTracker();
    scrambling = r.part === "scramble";
    let q = today ? old.orientation(r.raw) : hold.orientation(r.raw);
    if (first && !today) hold.startAs(IDENTITY);
    first = false;
    if (r.turn) {
      hold.turned();
      if (r.part === "cross" && !active) {
        active = true;
        if (today) {
          const at = readGrip(q);
          if (at.offDeg <= 35) old.align(gripQuaternion(at.grip));
          q = old.current!;
        }
      }
    }
    if (r.part === "last") active = false;
    // what the picture does beyond what the cube does
    if (last && r.part === last.part && ["cross", "f2l", "last"].includes(r.part)) out.jump = Math.max(out.jump, off(multiply(q, back(axes(r.raw))), multiply(last.q, back(axes(last.raw)))));
    last = { raw: r.raw, q, part: r.part };
    const before = tracker.grip;
    const change = tracker.update(q, r.t);
    if (r.part === "f2l") {
      f2l.push({ r, q, said: tracker.grip?.id ?? null });
      if (change && before) seen.push(rotationBetween(before, tracker.grip!));
    } else if (r.part === "table" && f2l.length) finish();
    if (r.part === "cross" && r.grip) held = r.grip;
  }
  finish();
  out.wrong = wrongN / n;
  return out;
}
const axes = (q: Quat): Quat => ({ x: q.x, y: q.z, z: -q.y, w: q.w });
const many = (solver: Partial<Solver>, today = false, sleep = -1) => {
  const all = [1, 2, 3, 4, 5].map((seed) => run({ ...solver, seed: seed * 7919 }, today, sleep));
  return { wrong: all.reduce((a, r) => a + r.wrong, 0) / 5, lost: all.reduce((a, r) => a + r.lost, 0), rotations: all.reduce((a, r) => a + r.rotations, 0), jump: Math.max(...all.map((r) => r.jump)), of: 200 };
};
// The numbers of the change: HOLD_NUMBERS=1 bun test src/logic/gyroHold.test.ts
if (process.env.HOLD_NUMBERS)
  for (const [name, s, sleep] of [["usual", {}], ["no drift", { drift: 0 }], ["drift 20/min", { drift: 20 }], ["lean 35", { lean: 35 }], ["lean 0", { lean: 0 }], ["sleeps", {}, 20], ["other vertical", { world: swing([0, 1, 0], [0, 0, 1]) }]] as [string, Partial<Solver>, number?][])
    console.log(name.padEnd(16), "today", JSON.stringify(many(s, true)), "\n".padEnd(17), "new  ", JSON.stringify(many(s, false, sleep)));

/** A cube held in `grip`, turned away by `yaw` in the cube's own world, as it sends it. */
const sends = (grip: Grip, yaw = 0, more: Quat = IDENTITY): Quat => {
  const m = normalize(multiply(aroundUp(yaw), multiply(more, gripQuaternion(grip))));
  return { x: m.x, y: -m.z, z: m.y, w: m.w };
};
const tip = (deg: number): Quat => ({ x: Math.sin((deg * Math.PI) / 360), y: 0, z: 0, w: Math.cos((deg * Math.PI) / 360) });
const WHITE_UP = gripOf("U", "F");
const YELLOW_UP = gripOf("D", "F");
const label = (h: HoldCalibrator) => readGrip(h.current!).grip.id;

describe("the hold over many solves", () => {
  test("a tilted first turn no longer moves what is up", () => {
    const [today, now] = [run({ seed: 15838 }, true), run({ seed: 15838 })];
    expect(today.lost).toBeGreaterThan(3);
    expect(now.lost).toBe(0);
    expect(now.wrong).toBeLessThan(0.06);
    expect(now.rotations).toBeGreaterThanOrEqual(39);
  });
  test("the picture never leaves the cube while turns are made", () => {
    expect(run({ seed: 15838 }).jump).toBeLessThan(0.5);
  });
  test("a cube that slept is held as before when it is back", () => {
    expect(run({ seed: 7919 }, false, 20).lost).toBe(0);
  });
  test("a cube whose vertical is not gravity is learned from its first F2L", () => {
    expect(run({ seed: 7919, world: swing([0, 1, 0], [0, 0, 1]) }).lost).toBeLessThanOrEqual(2);
  });
});

describe("one cube", () => {
  let now = 0;
  const fresh = () => ((now = 0), new HoldCalibrator(() => now));
  test("told by the user, it is exactly that", () => {
    const h = fresh();
    h.orientation(sends(YELLOW_UP, 70, tip(25)));
    h.calibrate(gripQuaternion(YELLOW_UP));
    expect(off(h.current!, gripQuaternion(YELLOW_UP))).toBeLessThan(0.1);
    expect(h.sure).toBe(true);
    // against gravity too: the picture is where the user wants it
    h.calibrate(gripQuaternion(WHITE_UP));
    expect(off(h.current!, gripQuaternion(WHITE_UP))).toBeLessThan(0.1);
  });
  test("yellow up and shown white up: yellow is up, and the front is a guess until a scramble", () => {
    const h = fresh();
    h.startAs(IDENTITY);
    h.orientation(sends(YELLOW_UP, 130, tip(20)));
    expect(readGrip(h.current!).grip.face.U).toBe("D");
    expect(h.sure).toBe(false);
    h.scrambledAs(IDENTITY);
    expect(h.sure).toBe(false);
    h.orientation(sends(WHITE_UP, 10, tip(20)));
    h.scrambledAs(IDENTITY);
    expect(label(h)).toBe(WHITE_UP.id);
    expect(h.sure).toBe(true);
  });
  test("lying still it only drifts, and that is taken out", () => {
    const h = fresh();
    h.orientation(sends(WHITE_UP));
    h.startAs(IDENTITY);
    for (; now < 600_000; now += 100) h.orientation(sends(WHITE_UP, now / 10_000));
    expect(off(h.current!, IDENTITY)).toBeLessThan(2);
  });
  test("a cross that was not down once does not count against gravity proven before", () => {
    const h = fresh();
    h.orientation(sends(YELLOW_UP));
    h.startAs(gripQuaternion(YELLOW_UP));
    const down: Vec = [0, -1, 0];
    h.crossWasDown(down);
    h.crossWasDown(down);
    expect(h.crossWasDown([0, 0, 1])).toBe(false);
    expect(label(h)).toBe(YELLOW_UP.id);
  });
});
