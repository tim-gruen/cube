import { describe, expect, test } from "bun:test";
import { applyMoves, encodeState, formatAlg, FRAMES, parseAlg, solvedState, statesEqual, view } from "@wodzik/cubecore/core";
import { heldAlg } from "./frameView";
import { attemptPlayback, reviewSpans, solutionPlayback } from "./trainerReview";
import type { TrainerAttempt } from "../types/trainer";

function attempt(moves: string[], times = moves.map((_, i) => i * 150)): TrainerAttempt {
  return {
    id: "review", endedAt: 0, type: "cross", face: "U", targetLength: 3,
    scramble: "F", caseState: encodeState(applyMoves(solvedState(), "R U F"))!,
    moves: moves.map((move, i) => ({ move, timestamp: times[i], relativeMs: times[i], phase: "active" })),
    timeMs: (times.at(-1) ?? 0) + 50, moveCount: moves.length, optimalLength: 3, overhead: 0, isDNF: false,
  };
}

describe("trainer attempt replay", () => {
  test("keeps separate quarters, inverse turns, full turns, and their real intervals", () => {
    const a = attempt(["R'", "R'", "U", "U'", "F", "F", "F", "F"], [0, 80, 600, 820, 1100, 1200, 1300, 1400]);
    const p = attemptPlayback(a);
    expect(p.recording.moves).toHaveLength(8);
    expect(p.turns.map((t) => t.raw)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(p.recording.moves.map((m) => m.t)).toEqual([500, 580, 1100, 1320, 1600, 1700, 1800, 1900]);
    expect(p.recording.totalMs).toBe(1950);
    expect(reviewSpans(a)).toEqual([{ move: "R2'", first: 0, last: 1 }, { move: "U", first: 2, last: 2 }, { move: "U'", first: 3, last: 3 }]);
  });

  test("uses the saved case rather than applying a scramble to a solved cube", () => {
    const a = attempt(["R"]);
    const p = attemptPlayback(a);
    const frame = FRAMES.find((f) => f.face.D === "U" && f.face.F === "F")!;
    expect(statesEqual(p.setup, view(applyMoves(solvedState(), "R U F"), frame))).toBe(true);
    expect(p.recording.scramble).toEqual([]);
  });

  test("every training frame reaches the same physical result", () => {
    for (const frame of FRAMES) {
      const a = { ...attempt(["R", "U'", "F", "D", "L'", "B"]), frameId: frame.id };
      const p = attemptPlayback(a);
      const physicalEnd = applyMoves(applyMoves(solvedState(), "R U F"), a.moves.map((m) => m.move).join(" "));
      expect(statesEqual(applyMoves(p.setup, p.recording.moves.map((m) => m.move)), view(physicalEnd, frame))).toBe(true);
    }
  });

  test("recorded rotations retain raw move indices and end in the correct grip", () => {
    const a = { ...attempt(["R", "R", "F", "U'"], [100, 200, 650, 900]), startRotation: "x2", rotations: [{ after: 2, t: 450, move: "y" }] };
    const p = attemptPlayback(a);
    expect(p.turns.map((t) => t.raw)).toEqual([0, 1, null, 2, 3]);
    expect(p.recording.moves.map((m) => m.t)).toEqual([100, 200, 450, 650, 900]);
    const physicalEnd = applyMoves(applyMoves(solvedState(), "R U F"), "R R F U'");
    expect(statesEqual(applyMoves(p.setup, p.recording.moves.map((m) => m.move)), applyMoves(physicalEnd, "x2 y"))).toBe(true);
  });

  test("comparison branches share the state before the selected raw turn in every frame", () => {
    for (const frame of FRAMES) {
      const a = { ...attempt(["R", "R", "U", "F'"]), frameId: frame.id, startRotation: "y", rotations: [] };
      const mine = attemptPlayback(a, true, 2);
      const physicalStart = applyMoves(applyMoves(solvedState(), "R U F"), "R R");
      const suggestion = solutionPlayback(mine.setup, heldAlg(parseAlg("U F'"), frame));
      expect(statesEqual(mine.setup, view(physicalStart, frame))).toBe(true);
      expect(statesEqual(applyMoves(mine.setup, mine.recording.moves.map((m) => m.move)), applyMoves(suggestion.setup, suggestion.recording.moves.map((m) => m.move)))).toBe(true);
      expect(formatAlg(mine.recording.moves.map((m) => m.move))).toBe(heldAlg(parseAlg("U F'"), frame));
      expect(mine.turns.map((t) => t.raw)).toEqual([2, 3]);
    }
  });

  test("consecutive cancelling regrips remain separate with their recorded times", () => {
    const a = { ...attempt(["R", "U"], [100, 900]), startRotation: "", rotations: [{ after: 1, t: 350, move: "y" }, { after: 1, t: 600, move: "y'" }] };
    const p = attemptPlayback(a);
    expect(formatAlg(p.recording.moves.map((m) => m.move))).toBe("R y y' U");
    expect(p.recording.moves.map((m) => m.t)).toEqual([100, 350, 600, 900]);
    expect(p.turns.map((t) => t.raw)).toEqual([0, null, null, 1]);
  });

  test("legacy records never invent a starting state", () => {
    expect(() => attemptPlayback({ ...attempt(["R"]), caseState: undefined })).toThrow("no saved starting cube state");
  });
});
