import { describe, expect, test } from "bun:test";
import { IDENTITY_FRAME, applyMoves, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { heldAlg } from "./frameView";
import { BOTTOM_COLOURS, frameForBottom } from "./trainerCatalog";
import { sequenceProgress } from "./cubecoreSequence";

describe("scrambles as held", () => {
  test("white down swaps U/D and R/L while preserving turn directions", () => {
    expect(heldAlg(parseAlg("R U F' L2 D' B"), frameForBottom("U")))
      .toBe("L D F' R2 U' B");
  });

  test("every training grip tracks the same physical moves, including mistakes and repairs", () => {
    const notation = "R U2 F' L D B2";
    const start = applyMoves(solvedState(), parseAlg("F R U"));
    const moves = ["R", "U", "F", "F'", "U", "F'", "L", "D", "B2"];
    for (const [bottom] of BOTTOM_COLOURS) {
      const frame = frameForBottom(bottom);
      const display = heldAlg(parseAlg(notation), frame);
      for (let i = 0; i <= moves.length; i++) {
        const physical = sequenceProgress(notation, { start, frame: IDENTITY_FRAME }, moves.slice(0, i))!;
        const held = sequenceProgress(display, { start, frame }, moves.slice(0, i))!;
        expect(held.tokens).toEqual(physical.tokens);
        expect(held.complete).toBe(physical.complete);
        expect(held.hadErrors).toBe(physical.hadErrors);
      }
      expect(sequenceProgress(display, { start, frame }, moves)?.complete).toBe(true);
    }
  });
});
