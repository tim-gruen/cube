import { describe, expect, it } from "bun:test";
import { keyOfAlg, turnsIn } from "./turns";

describe("the same algorithm", () => {
  it("however it is written: two layers or a turn of the cube, a slice or two sides", () => {
    expect(keyOfAlg("r U R'")).toBe(keyOfAlg("L x U R'")!);
    expect(keyOfAlg("M' U M")).toBe(keyOfAlg("L R' x U x' L' R")!);
  });
  it("from any side, for the last layer", () => {
    for (const y of ["y", "y2", "y'"]) expect(keyOfAlg(`${y} R U R' U R U2 R'`)).toBe(keyOfAlg("R U R' U R U2 R'")!);
  });
  it("with the top turned before and after it, and with a turn taken back", () => {
    expect(keyOfAlg("U2 F R U R' U' F' U")).toBe(keyOfAlg("F R U R' U' F'")!);
    expect(keyOfAlg("F R U U U' R' D D' U' F'")).toBe(keyOfAlg("F R U R' U' F'")!);
    expect(keyOfAlg("F R U' U' R' F'")).toBe(keyOfAlg("F R U2 R' F'")!);
  });
  it("a pair: the same turns into another slot", () => {
    expect(keyOfAlg("L' U' L", "FL")).toBe(keyOfAlg("F' U' F", "FR")!);
  });
});
describe("another algorithm", () => {
  it("that does the same to the cube", () => {
    expect(keyOfAlg("R U2 R' U' R U R' U' R U' R'")).not.toBe(keyOfAlg("R U R' U R U' R' U R U2 R'"));
  });
  it("mirrored", () => expect(keyOfAlg("R U R' U R U2 R'")).not.toBe(keyOfAlg("L' U' L U' L' U2 L")));
});
it("only the top is nothing; what is no algorithm has no key", () => {
  expect(keyOfAlg("U2")).toBe("");
  expect(turnsIn("")).toBe(0);
  expect(keyOfAlg("R Q")).toBeNull();
});
