import { describe, expect, test } from "bun:test";
import { type Quat, gripOf, gripQuaternion, multiply, normalize, rotateGrip } from "@wodzik/cubecore/bluetooth";
import type { RotationRecord } from "../types/solve";
import { seeded, turnedByHand } from "../testing/hands";
import { tokensOf } from "./algDrill/turns";
import { angleBetween, slerp, type TrackSample } from "./orientationTrack";
import { aroundUp } from "./gyroHold";
import { readHeld, readTry, turned, upright } from "./heldTrack";
import { heldTokens } from "./solveRotations";

const about = (x: number, z: number, deg: number): Quat => ({ x: x * Math.sin((deg * Math.PI) / 360), y: 0, z: z * Math.sin((deg * Math.PI) / 360), w: Math.cos((deg * Math.PI) / 360) });
/** White down for 12 seconds: held in one hold after another, 200 ms from one to the next, a hand's tremor on top. */
function track(rotations: string[]): TrackSample[] {
  let grip = gripOf("D", "F");
  const out: TrackSample[] = [];
  const each = 12_000 / (rotations.length + 1);
  for (let k = 0; k <= rotations.length; k++) {
    const from = gripQuaternion(grip);
    if (k) grip = rotateGrip(grip, rotations[k - 1]);
    for (let t = 0; t < each; t += 50) {
      const wave = about(Math.sin(t / 300), Math.cos(t / 450), 7);
      out.push({ t: k * each + t, q: normalize(multiply(wave, slerp(from, gripQuaternion(grip), Math.min(1, t / 200)))) });
    }
  }
  return out;
}
const real = track(["y", "y'", "y2"]);
const wrong = (turn: Quat) => turned(real, turn);

describe("a track put right by the cross being down", () => {
  test("recorded as held: hardly moved", () => {
    expect(upright(real, "U", 0, 12_000)!.deg).toBeLessThan(4);
  });
  test("30 degrees off to a side and 20 around: found", () => {
    const recorded = wrong(normalize(multiply(aroundUp(20), about(0.8, 0.6, 30))));
    const back = turned(recorded, upright(recorded, "U", 0, 12_000)!.turn);
    const off = back.map(({ q }, i) => angleBetween(q, real[i].q));
    expect(Math.max(...off)).toBeLessThan(6);
  });
  test("a quarter turn over: nobody can say", () => {
    expect(upright(wrong(about(1, 0, 90)), "U", 0, 12_000)).toBeNull();
  });
  test("halfway between two fronts: not sure, and the other one is named", () => {
    const up = upright(wrong(aroundUp(44)), "U", 0, 12_000)!;
    expect(up.sure).toBe(false);
    expect([1, 3]).toContain(up.other);
  });
});

describe("a solve read as it was held", () => {
  // three pairs' worth of turns on the right and left, a regrip, and a last layer with two-layer turns
  const F2L = "R U R' U' L' U L U R U2 R' y U' L' U L R U' R' U R U R' U L' U' L";
  const FAT = ["f R U R' U' f'", "R U R' U R U2 R'"];
  const made = turnedByHand([...tokensOf(F2L), ...tokensOf(FAT[0])], gripOf("D", "F"), { random: seeded(21), tps: 5 });
  const last = made.moves.length - 6;
  const f2l = { from: 0, to: made.moves[last - 1].relativeMs, inside: 0, cross: "U" as const, moves: made.moves };
  const shown = (held: { startRotation: string; rotations: RotationRecord[] } | null) => held && heldTokens({ moves: made.moves as never, ...held })!.map((t) => t.move).join(" ");
  const steps = [{ from: last, algs: FAT }];
  const written = [...tokensOf(F2L), ...tokensOf(FAT[0])].map((t) => (t === "U2" ? "U U" : t)).join(" ");

  test("with its two-layer turns, whatever the gyroscope was set to", () => {
    for (const turn of [aroundUp(0), aroundUp(90), aroundUp(180), normalize(multiply(aroundUp(35), about(0.6, 0.8, 25)))]) {
      const read = readHeld({ ...f2l, track: turned(made.track, turn), steps });
      expect(shown(read)).toBe(written);
      expect(read!.startRotation).toBe("z2");
    }
  });
  test("without an algorithm of the last layer the turns of the sides say which is the front", () => {
    const read = readHeld({ ...f2l, track: turned(made.track, aroundUp(43)), steps: [] });
    expect(read!.startRotation).toBe("z2");
  });
  test("nothing is said when the cross was not down", () => {
    expect(readHeld({ ...f2l, track: turned(made.track, about(1, 0, 90)), steps })).toBeNull();
  });
  test("a try of an algorithm alone", () => {
    const made = turnedByHand(tokensOf(`U ${FAT[0]}`), gripOf("D", "F"), { random: seeded(9), tps: 8, yaw: 20 });
    const read = readTry({ track: made.track, moves: made.moves, cross: "U", inside: 0, steps: [{ from: 0, algs: FAT }] })!;
    expect(heldTokens({ moves: made.moves as never, ...read })!.map((t) => t.move).join(" ")).toBe(`U ${FAT[0]}`);
  });
  test("of two algorithms that are the same turns for the cube, the one that was held so", () => {
    const algs = ["L' U' L U L F' L' F", "r' F' r U r U' r' F"];
    let right = 0;
    for (let seed = 1; seed <= 20; seed++)
      for (const alg of algs) {
        const made = turnedByHand(tokensOf(alg), gripOf("D", "F"), { random: seeded(seed * 97), tps: 6, yaw: 10 });
        const read = readTry({ track: made.track, moves: made.moves, cross: "U", inside: 0, steps: [{ from: 0, algs }] })!;
        if (heldTokens({ moves: made.moves as never, ...read })!.map((t) => t.move).join(" ") === alg) right++;
      }
    expect(right).toBeGreaterThanOrEqual(35);
  });
});
