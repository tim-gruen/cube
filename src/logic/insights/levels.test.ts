import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { LEVELS, LEVEL_MOVES, LEVEL_PARTS, LEVEL_TARGETS, autoLevel, levelCells, typicalAt } from "./levels";

const sum = (o: object) => Object.values(o).reduce((a: number, b: number) => a + b, 0);

describe("levels", () => {
  it("autoLevel: the slowest band at or under the usual", () => {
    expect(autoLevel(14892)).toBe(12);
    expect(autoLevel(15500)).toBe(15);
    expect(autoLevel(25000)).toBe(20);
    expect(autoLevel(9000)).toBe(10);
    expect(autoLevel(null)).toBe(20);
  });

  it("the parts, and the stage totals made from them, sum to the level", () => {
    for (const l of LEVELS) {
      expect(sum(LEVEL_PARTS[l])).toBe(l * 1000);
      expect(sum(LEVEL_TARGETS[l])).toBe(l * 1000);
    }
    // S1 (docs/coach/01-research.md)
    expect(LEVEL_TARGETS[15]).toEqual({ cross: 2000, f2l: 7500, oll: 2300, pll: 3200 });
    expect(LEVEL_TARGETS[12]).toEqual({ cross: 1500, f2l: 6000, oll: 1900, pll: 2600 });
    expect(LEVEL_TARGETS[10]).toEqual({ cross: 1200, f2l: 5000, oll: 1650, pll: 2150 });
  });

  it("plausible for CFOP: every part shrinks with the level, F2L about half, turning at 5 to 8 moves a second", () => {
    for (const [slow, fast] of [[20, 15], [15, 12], [12, 10]] as const)
      for (const k of Object.keys(LEVEL_PARTS[20]) as (keyof (typeof LEVEL_PARTS)[20])[]) expect(LEVEL_PARTS[fast][k]).toBeLessThan(LEVEL_PARTS[slow][k]);
    for (const l of LEVELS) {
      const share = LEVEL_TARGETS[l].f2l / (l * 1000);
      expect(share).toBeGreaterThan(0.48);
      expect(share).toBeLessThan(0.56);
      const perMove = LEVEL_PARTS[l].f2lTurn / LEVEL_MOVES[l].f2l;
      expect(perMove).toBeGreaterThan(125);
      expect(perMove).toBeLessThan(200);
    }
  });

  it("typicalAt: the level itself, and between two levels a sum that fits", () => {
    expect(typicalAt(12000).parts).toEqual(LEVEL_PARTS[12]);
    expect(Math.round(sum(typicalAt(13500).parts) as number)).toBe(13500);
    expect(Math.round(sum(typicalAt(26000).parts) as number)).toBe(26000);
    expect(Math.round(sum(typicalAt(8000).parts) as number)).toBe(8000);
  });

  it("a row's look, pause and turn add up to its total", () => {
    for (const l of LEVELS)
      for (const r of ["cross", "f2l-2", "f2l", "oll", "pll", "solve"]) {
        const c = levelCells(r, l)!;
        expect(c.lookMs + c.pauseMs + c.turnMs).toBe(c.totalMs);
      }
    expect(levelCells("solve", 20)).toMatchObject({ totalMs: 20000, moves: 72 });
    expect(levelCells("f2l-2", 12)).toMatchObject({ lookMs: 268, moves: 8 });
  });
});
