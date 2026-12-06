import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { autoLevel, levelCells } from "./levels";

describe("levels", () => {
  it("autoLevel: the slowest band at or under the usual", () => {
    expect(autoLevel(14892)).toBe(12);
    expect(autoLevel(15500)).toBe(15);
    expect(autoLevel(25000)).toBe(20);
    expect(autoLevel(9000)).toBe(10);
    expect(autoLevel(null)).toBe(20);
  });

  it("a pair at sub-12: Total 1575, Look 0, Turn 1575, Moves 7.5", () => {
    expect(levelCells("f2l-2", 12)).toEqual({ totalMs: 1575, lookMs: 0, pauseMs: 0, turnMs: 1575, moves: 7.5 });
  });

  it("OLL at sub-15: Look is the gap target minus the turning allowance", () => {
    expect(levelCells("oll", 15)).toEqual({ totalMs: 2300, lookMs: 300, pauseMs: 0, turnMs: 2000, moves: null });
  });

  it("the solve at sub-20: the level itself, and the total moves", () => {
    expect(levelCells("solve", 20)).toMatchObject({ totalMs: 20000, moves: 65 });
  });
});
