import { describe, expect, test } from "bun:test";
import { type Quat, gripOf, gripQuaternion, multiply, normalize, rotateGrip } from "@wodzik/cubecore/bluetooth";
import { slerp, type TrackSample } from "./orientationTrack";
import { aroundUp } from "./gyroHold";
import { rotationsOf, turned, upright } from "./heldTrack";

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
const moves = Array.from({ length: 40 }, (_, i) => ({ relativeMs: 200 + i * 290 }));
const real = track(["y", "y'", "y2"]);
const wrong = (turn: Quat) => turned(real, turn);

describe("a track read as the cube was held", () => {
  test("recorded as held: left alone", () => {
    expect(upright(real, "U", 0, 12_000).is).toBe("fine");
  });
  test("30 degrees off to a side and 20 around: found, and the rotations are all there again", () => {
    const recorded = wrong(normalize(multiply(aroundUp(20), about(0.8, 0.6, 30))));
    const how = upright(recorded, "U", 0, 12_000);
    if (how.is !== "off") throw new Error(how.is);
    const read = rotationsOf(turned(recorded, how.turn), moves)!;
    expect(read.startRotation).toBe("z2");
    expect(read.rotations.map((r) => r.move)).toEqual(["y", "y'", "y2"]);
  });
  test("a rotation that was recorded keeps its place among the turns", () => {
    const [first] = rotationsOf(real, moves)!.rotations;
    expect(rotationsOf(real, moves, [{ ...first, after: first.after + 1 }])!.rotations[0].after).toBe(first.after + 1);
  });
  test("a quarter turn over, or halfway between two fronts: nothing is said", () => {
    expect(upright(wrong(about(1, 0, 90)), "U", 0, 12_000).is).toBe("unknown");
    expect(upright(wrong(aroundUp(44)), "U", 0, 12_000).is).toBe("unknown");
  });
});
