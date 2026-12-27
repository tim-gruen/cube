import { expect, test } from "bun:test";
import { applyMoves, solvedState } from "@wodzik/cubecore/core";
import { isRepeat, strayed, isLeftOver } from "./round";

test("a case is a repeat when it was seen, not when it only got a new scramble", () => {
  expect(isRepeat()).toBe(false);
  expect(isRepeat({})).toBe(true);
  expect(isRepeat({ retry: true })).toBe(true);
  expect(isRepeat({ retry: false })).toBe(false);
});

test("a lost turn, or a cube turned out of sight, is noticed", () => {
  const from = applyMoves(solvedState(), "R U F2");
  const moves = [{ move: "L" }, { move: "D'" }];
  expect(strayed(applyMoves(from, "L D'"), from, moves)).toBe(false);
  expect(strayed(from, from, [])).toBe(false);
  expect(strayed(applyMoves(from, "L B D'"), from, moves)).toBe(true);
});

test("a turn right after a case does not ask for the next one", () => {
  expect(isLeftOver(170, false)).toBe(true);
  expect(isLeftOver(500, false)).toBe(false);
  // the hands rested before the last turn of the top
  expect(isLeftOver(700, true)).toBe(true);
  expect(isLeftOver(1500, true)).toBe(false);
});
