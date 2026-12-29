import { afterAll, beforeEach, expect, test } from "bun:test";
import "../testSetup";
import { applyMoves, solvedState, statesEqual } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import { stageSolver } from "@wodzik/cubecore/solve";
import { isBackupKey } from "../logic/backupKeys";
import { frameForBottom } from "../logic/trainerCatalog";
import { crossSolves, onCrossSolves, resetCrossSolves, setCrossSolves, takeCrossScramble } from "./crossSolves";
import { cubecoreSolver } from "./cubecoreSolver";

const NEXT = "nact_next_cross_scramble";
afterAll(() => cubecoreSolver().terminate());
beforeEach(() => {
  localStorage.clear();
  resetCrossSolves();
});
const kept = async () => {
  for (let i = 0; i < 500 && !localStorage.getItem(NEXT); i++) await new Promise((r) => setTimeout(r, 20));
  return JSON.parse(localStorage.getItem(NEXT)!) as { of: string; moves: string };
};

test("off at first; on, with its length, after a reload; an unknown length is the usual one", () => {
  expect(crossSolves()).toEqual({ on: false, length: "6" });
  let told = 0;
  const off = onCrossSolves(() => told++);
  setCrossSolves({ on: true, length: "5-6" });
  off();
  setCrossSolves({ length: "7" });
  expect(told).toBe(1);
  resetCrossSolves();
  expect(crossSolves()).toEqual({ on: true, length: "7" });
  localStorage.setItem("nact_cross_solves", JSON.stringify({ on: true, length: "12" }));
  resetCrossSolves();
  expect(crossSolves()).toEqual({ on: true, length: "6" });
  localStorage.setItem("nact_cross_solves", "{");
  resetCrossSolves();
  expect(crossSolves().on).toBe(false);
  // goes along in a backup; the scramble that waits does not
  expect([isBackupKey("nact_cross_solves"), isBackupKey(NEXT)]).toEqual([true, false]);
});

test("a scramble with that cross, the next one made ahead and never used for another length or colour", async () => {
  const cross = stageSolver(CFOP_TRAINERS.cross());
  const length = (state: Parameters<typeof cross.distance>[0], face: "U" | "D") => cross.distance(state, { frame: frameForBottom(face) });
  const first = await takeCrossScramble("5", "U");
  expect(statesEqual(applyMoves(solvedState(), first.moves), first.state)).toBe(true);
  expect(length(first.state, "U")).toBe(5);
  const next = await kept();
  expect(next.of).toBe("5|U");
  expect(next.moves).not.toBe(first.moves);
  expect((await takeCrossScramble("5", "U")).moves).toBe(next.moves);
  await kept();
  expect(length((await takeCrossScramble("7", "U")).state, "U")).toBe(7);
  expect(length((await takeCrossScramble("7", "D")).state, "D")).toBe(7);
  expect([5, 6]).toContain(length((await takeCrossScramble("5-6", "U")).state, "U"));
}, 60_000);
