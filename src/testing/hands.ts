/**
 * Hands that turn an algorithm on a smart cube with a gyroscope: the turns as
 * the cube reports them, against its core, and 11 readings a second of the
 * core's orientation, late, tilted, wobbling, with the front somewhat off. For
 * the tests of logic/heldTurns: what was really turned is known.
 */

import { type Grip, type Quat, gripQuaternion, multiply, normalize, rotateGrip } from "@wodzik/cubecore/bluetooth";
import type { Face } from "@wodzik/cubecore/core";
import { slerp, type TrackSample } from "../logic/orientationTrack";

export interface Hands {
  random: () => number;
  /** Turns a second. */
  tps: number;
  /** How far the front is off (degrees). */
  yaw?: number;
  /** Ms between the readings. */
  every?: number;
  /** Scales the wobble of the hands (1: about 6 degrees, and up to 15 with a turn). */
  wobble?: number;
}
const about = (x: number, y: number, z: number, deg: number): Quat => {
  const l = Math.hypot(x, y, z) || 1;
  const s = Math.sin((deg * Math.PI) / 360) / l;
  return { x: x * s, y: y * s, z: z * s, w: Math.cos((deg * Math.PI) / 360) };
};
/** What the cube reports for a letter, and what its core does. */
const REPORTS: Record<string, { sides: string[]; core?: string }> = {
  r: { sides: ["L"], core: "x" },
  l: { sides: ["R"], core: "x'" },
  u: { sides: ["D"], core: "y" },
  d: { sides: ["U"], core: "y'" },
  f: { sides: ["B"], core: "z" },
  b: { sides: ["F"], core: "z'" },
  M: { sides: ["R", "L'"], core: "x'" },
  E: { sides: ["U", "D'"], core: "y'" },
  S: { sides: ["F'", "B"], core: "z" },
};
const inverse = (m: string) => (m.endsWith("'") ? m.slice(0, -1) : `${m}'`);

/** `tokens`: "R", "f'", "U2", "M2", and "y" for the whole cube. Half turns come as two quarters. */
export function turnedByHand(tokens: readonly string[], begin: Grip, { random, tps, yaw = 0, every = 90, wobble = 1 }: Hands): { moves: { move: string; relativeMs: number }[]; track: TrackSample[]; end: Grip } {
  const moves: { move: string; relativeMs: number }[] = [];
  /** The core's way: from one hold to the next between two times. */
  const ways: { from: Quat; to: Quat; begun: number; done: number }[] = [];
  let grip = begin;
  let t = 300;
  const turn = (rotation: string, begun: number, done: number) => {
    const to = rotateGrip(grip, rotation);
    ways.push({ from: gripQuaternion(grip), to: gripQuaternion(to), begun, done });
    grip = to;
  };
  for (const token of tokens) {
    const back = token.endsWith("'");
    const half = token.includes("2");
    const letter = token[0];
    if ("xyz".includes(letter)) {
      const ms = 180 + random() * 250;
      turn(token, t + 20, t + 20 + ms);
      t += ms * 0.9;
      continue;
    }
    for (let k = 0; k < (half ? 2 : 1); k++) {
      t += (1000 / tps) * (k ? 0.6 : 0.6 + random() * 0.8);
      const { sides, core } = REPORTS[letter] ?? { sides: [letter] };
      const dir = back ? inverse : (m: string) => m;
      const order = sides.length > 1 && random() < 0.5 ? [...sides].reverse() : sides;
      order.forEach((s, n) => {
        const m = dir(s);
        moves.push({ move: grip.face[m[0] as Face] + m.slice(1), relativeMs: Math.round(t + n * random() * 40) });
      });
      if (core) turn(dir(core), t - 70 - random() * 40, t + 10 + random() * 40);
    }
  }
  const end = t + 500;
  const lean = mul(about(0, 1, 0, yaw), about(1, 0, 0, 10 + random() * 25), about(0, 0, 1, (random() - 0.5) * 16));
  const phase = [random() * 9, random() * 9, random() * 9];
  const track: TrackSample[] = [];
  for (let at = 0; at < end; at += every * (0.8 + random() * 0.4)) {
    let q = ways.length ? ways[0].from : gripQuaternion(begin);
    for (const w of ways) if (at >= w.begun) q = slerp(w.from, w.to, Math.min(1, (at - w.begun) / Math.max(1, w.done - w.begun)));
    // a turn drags the cube along a little
    const pull = moves.reduce((a, m) => a + Math.max(0, 1 - Math.abs(m.relativeMs - at) / 90), 0);
    const hand = about(Math.sin(at / 130 + phase[0]), Math.sin(at / 210 + phase[1]), Math.sin(at / 170 + phase[2]), wobble * (6 + 9 * Math.min(1, pull) * random()));
    track.push({ t: Math.round(at + 50 + random() * 60), q: mul(lean, hand, q) });
  }
  return { moves, track, end: grip };
}
const mul = (...qs: Quat[]) => normalize(qs.reduce(multiply));
export const seeded = (seed: number) => () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
