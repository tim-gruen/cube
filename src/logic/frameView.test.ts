import { describe, expect, test } from "bun:test";
import { FRAMES, IDENTITY_FRAME, OrientationTracker, SequenceTracker, applyMoves, formatMove, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { heldAlg, undoAsHeld } from "./frameView";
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

describe("the turns that take a slip back", () => {
  const TURNS = [..."URFDLB"].flatMap((f) => [f, `${f}'`]);
  const ALGS = ["R U2 F' L D B2", "R U R' y F' U' F", "x R' U R' D2 R U' R' D2 R2 x'", "r U R' U' r' F R F'", "M2 U M U2 M' U M2", "f R U R' U' f'", "y' R' U' R d' R U R'"];
  test("are what the holder's hands undo, in every grip, before every move of algorithms with rotations, wide turns and slices", () => {
    let checked = 0;
    for (const [grip, start] of FRAMES.entries())
      for (const alg of ALGS) {
        const written = parseAlg(alg);
        for (let k = 0; k < written.length; k++) {
          // a rotation is not a turn: the slip comes after it
          if ("xyz".includes(written[k].family)) continue;
          // two of the twelve each time: all come up before every kind of move, over the grips
          for (const slip of [TURNS[(k + grip) % 12], TURNS[(k * 5 + grip + 7) % 12]]) {
            // what the hands do: k moves right, then a turn they name `slip`
            const hands = new OrientationTracker(start);
            const tracker = new SequenceTracker(alg, solvedState(), { frame: start });
            for (const m of written.slice(0, k)) for (const t of hands.push(m)) tracker.push(t);
            for (const t of hands.push(parseAlg(slip)[0])) tracker.push(t);
            if (tracker.progress.undo.length !== 1) continue; // the move due, or part of it
            const back = slip.endsWith("'") ? slip[0] : `${slip}'`;
            const names = undoAsHeld(tracker, start).map(formatMove);
            expect(names).toEqual([back]);
            checked++;
          }
        }
      }
    expect(checked).toBeGreaterThan(1300);
  }, 120_000);
});
