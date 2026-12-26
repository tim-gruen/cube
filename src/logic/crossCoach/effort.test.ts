import { describe, expect, it } from "bun:test";
import { seededRandom } from "@wodzik/cubecore/solve";
import { NOTICEABLE, effortOf } from "./effort";
import { B, D, F, L, R, U, faceOf, isHalf, parseTokens } from "./crossModel";

const effort = (alg: string) => effortOf(parseTokens(alg.split(" "))).effort;

/** Left for right: R ↔ L', U ↔ U', F ↔ F' … */
const mirrored = (moves: readonly number[]) =>
  moves.map((m) => ({ [U]: U, [R]: L, [F]: F, [D]: D, [L]: R, [B]: B })[faceOf(m)]! * 3 + (isHalf(m) ? 1 : 2 - (m % 3)));

/** Pairs of sequences where experienced solvers agree; the same length but for the last group. */
const EASIER: [string, string, string][] = [
  // wrists
  ["R U R' U'", "R U R U", "the wrist comes back instead of running on into a regrip"],
  ["R U R'", "R U R", "the same, in three turns"],
  ["R U R' U'", "R U L U'", "one hand and its index finger, against both wrists turned and left so"],
  ["R' F R", "R' F R'", "out and back"],
  // what a turn leaves ready
  ["R' F", "R F", "R' brings the right index finger to F; R takes it away"],
  ["L F'", "L' F'", "the same on the left"],
  ["R' F R", "R F R'", "so the trigger is this way round"],
  ["R' F R F'", "R F R F'", "the sledgehammer against the same letters without its wrist"],
  ["F R' F' R", "F R' F' R'", "its inverse, with the wrist coming back"],
  // fingers
  ["U R U'", "F R F'", "U lies under the index fingers"],
  ["R U R'", "R D R'", "index before ring finger"],
  ["R U' R'", "R F' R'", "U' is flicked after R, F' is reached for"],
  ["R D R'", "F D F'", "D from a turned wrist, against F and D pulling the hands apart"],
  ["R U2 R'", "R F2 R'", "a double flick on top; F2 has none as good"],
  ["R U R'", "R U2 R'", "one flick before two"],
  ["R' D' R", "B D' B'", "no letting go"],
  // hands
  ["R L' F", "R F L'", "opposite sides together"],
  ["R U R' F'", "B U B' F'", "B lets go of the cube"],
  // a cross is planned: fluent turns do not pay for many more of them
  ["L F D' R", "R U R' U' R' F", "four plain turns before six fluent ones"],
  ["R F D", "R U R' U'", "three before a trigger of four"],
  ["F2 D", "R U R' D", "a half turn before two more turns"],
  // B: the hand is put there while planning, or has nothing to come back for
  ["B' R F D L", "R F B' D L", "B first, not in the middle"],
  ["R F D L B'", "R F B' D L", "B last, not in the middle"],
  ["R' F D L B'", "L2 D F R2 D' R", "five turns with a B' at the end before six with two half turns"],
  ["R' F D L", "R' F D B'", "but still the worst side"],
];

describe("effort: sequences solvers agree on", () => {
  for (const [a, b, why] of EASIER) it(`${a} before ${b}: ${why}`, () => expect(effort(a)).toBeLessThan(effort(b)));

  it("clearly so for the plainest", () => {
    for (const [a, b] of [["R U R' U'", "R U R U"], ["R' F R", "R F R"], ["R U R'", "B U B'"]]) expect(effort(b) - effort(a)).toBeGreaterThan(NOTICEABLE);
  });

  it("the well-known triggers are the easiest of their shape, without a list of them", () => {
    // Every X Y X⁻¹ of quarter turns with X a side: the ones known as fluent are in the cheapest quarter.
    const quarters = ["", "'"];
    const all = ["R", "L", "F", "B"].flatMap((x) => quarters.flatMap((p) => ["U", "D", "R", "L", "F", "B"].filter((y) => y !== x && x + y !== "RL" && x + y !== "LR" && x + y !== "FB" && x + y !== "BF").flatMap((y) => quarters.map((q) => `${x}${p} ${y}${q} ${x}${p ? "" : "'"}`))));
    const cheapest = [...all].sort((a, b) => effort(a) - effort(b)).slice(0, all.length / 4);
    for (const known of ["R U R'", "R U' R'", "R' U' R", "R' U R", "L' U' L", "L' U L", "L U L'", "L U' L'", "R' F R", "L F' L'"]) expect(cheapest).toContain(known);
  });
});

it("left and right are mirrors", () => {
  const random = seededRandom(5);
  for (let n = 0; n < 3000; n++) {
    const moves: number[] = [];
    while (moves.length < 1 + (n % 9)) {
      const m = Math.floor(random() * 18);
      if (!moves.length || faceOf(m) !== faceOf(moves.at(-1)!)) moves.push(m);
    }
    const [a, b] = [effortOf(moves), effortOf(mirrored(moves))];
    expect(b.effort).toBeCloseTo(a.effort, 6);
    expect(b.regrips).toBe(a.regrips);
  }
});

it("another turn never makes it easier", () => {
  const random = seededRandom(6);
  for (let n = 0; n < 1000; n++) {
    const moves = Array.from({ length: 6 }, () => Math.floor(random() * 18)).filter((m, i, all) => i === 0 || faceOf(m) !== faceOf(all[i - 1]));
    expect(effortOf(moves).effort).toBeGreaterThan(effortOf(moves.slice(0, -1)).effort);
  }
});
