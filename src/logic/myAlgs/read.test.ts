import { describe, expect, it } from "bun:test";
import "../../testSetup";
import { heldSolveOf } from "../../testing/heldSolve";
import { trimHeld, usesOf } from "./read";
import { keyOfAlg } from "./turns";

const CROSS = "F R' D2 L";
const PAIRS = ["U R U' R'", "U' L' U L", "U L U' L'", "U' R' U R"];
const SUNE = "R U R' U R U2 R'";
const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
const uses = (parts: string[], gyro = true) => {
  const r = heldSolveOf("a", parts, { gyro });
  return usesOf(r, r.cfop);
};

describe("what a solve says", () => {
  const all = uses([CROSS, ...PAIRS, "U", SUNE, "U'", T, "U"]);
  it("the case of every step, and the turns it was done with", () => {
    expect(all.map((u) => u.kind)).toEqual(["f2l", "f2l", "f2l", "f2l", "oll", "pll"]);
    expect(all[4]).toMatchObject({ name: "OLL 27", key: keyOfAlg(SUNE)!, held: SUNE });
    expect(all[5]).toMatchObject({ name: "T", key: keyOfAlg(T)!, held: T });
  });
  it("where the slot was", () => {
    expect(all.slice(0, 4).map((u) => u.slot)).toEqual(["FR", "FL", "BL", "BR"]);
    expect(all[0].name).toBe(all[2].name);
  });
  it("without a gyroscope the turns, but not the slot in the hands", () => {
    const without = uses([CROSS, ...PAIRS, "U", SUNE, "U'", T, "U"], false);
    expect(without.map((u) => u.key)).toEqual(all.map((u) => u.key));
    expect(without.every((u) => u.slot === undefined && u.held === undefined)).toBe(true);
  });
});

it("a last layer from another side is the same algorithm", () => {
  const [oll] = uses([CROSS, ...PAIRS, "y'", SUNE, T]).filter((u) => u.kind === "oll");
  expect(oll).toMatchObject({ name: "OLL 27", key: keyOfAlg(SUNE)!, held: SUNE });
});

it("the cube turned in the middle of a pair: the slot is the one it began with, so that the text does what it says", () => {
  const way = "R U R' U y' R' U' R";
  const [u] = uses([CROSS, "U'", way, "y", ...PAIRS.slice(1), SUNE, T]);
  expect(u).toMatchObject({ slot: "FR", held: way, key: keyOfAlg(way, "FR")! });
});

it("a turn made and taken back is seen", () => {
  const [oll] = uses([CROSS, ...PAIRS, "R U R' U R U2 L L' R'", T]).filter((u) => u.kind === "oll");
  expect(oll).toMatchObject({ slip: true, key: keyOfAlg(SUNE)! });
});

it("two algorithms in a row are two", () => {
  const [oll] = uses([CROSS, ...PAIRS, "F R U R' U' F'", "U", SUNE, T]).filter((u) => u.kind === "oll");
  expect(oll.two).toBe(true);
});

it("what is no part of the algorithm goes; tipped over, U is not the top", () => {
  expect(trimHeld("U' y R U R' U2 y'".split(" "))).toEqual(["R", "U", "R'"]);
  expect(trimHeld("x R2 F R F' R U2 r' U r U2 x'".split(" ")).join(" ")).toBe("x R2 F R F' R U2 r' U r U2");
});
