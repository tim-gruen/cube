import { expect, test } from "bun:test";
import "../testSetup";
import { applyMoves, solvedState } from "@wodzik/cubecore/core";
import { scrambleTo } from "./scrambleTo";

test("a scramble by hand: the turns made, or the solve backwards when the cube was not solved before them", () => {
  const own = "R U F' L2";
  expect(scrambleTo(applyMoves(solvedState(), own), own, ["L", "L", "F", "U'", "R'"])).toBe(own);
  // mixed on from B D
  const state = applyMoves(solvedState(), `B D ${own}`);
  const solve = ["L", "L", "F", "U'", "R'", "D'", "B'"];
  const s = scrambleTo(state, own, solve);
  expect(s).not.toBe(own);
  expect(applyMoves(solvedState(), s)).toEqual(state);
  // stopped before the cube was solved
  expect(scrambleTo(state, own, solve.slice(0, 3))).toBe(own);
});
