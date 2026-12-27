import { expect, test } from "bun:test";
import { cubeConnected, isWakingTurn, noteWaking } from "./wakingTurns";

const turn = (at: number) => (noteWaking(at), isWakingTurn());

test("turns under way when the cube comes back are no beginning, until the hands rest", () => {
  cubeConnected(1000);
  expect([1100, 1300, 1800, 2300].map(turn)).toEqual([true, true, true, true]);
  // a rest, then the algorithm from its start
  expect([3000, 3100, 3200].map(turn)).toEqual([false, false, false]);
});

test("a cube that comes back and lies still: its first turn counts", () => {
  cubeConnected(5000);
  expect([5400, 5500].map(turn)).toEqual([false, false]);
});
