import { describe, expect, test } from "bun:test";
import { applyMoves, encodeState, formatAlg, FRAMES, parseAlg, solvedState, statesEqual, view } from "@wodzik/cubecore/core";
import { heldAlg } from "./frameView";
import { attemptPlayback, continued, divergence, reviewSolutions, reviewSpans, reviewVerdict } from "./trainerReview";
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
      const suggestion = heldAlg(parseAlg("U F'"), frame);
      expect(statesEqual(mine.setup, view(physicalStart, frame))).toBe(true);
      expect(statesEqual(applyMoves(mine.setup, mine.recording.moves.map((m) => m.move)), applyMoves(mine.setup, suggestion))).toBe(true);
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

describe("what should I have done", () => {
  const row = (move: string, distBefore: number, distAfter: number) => ({ move, distBefore, distAfter, wasted: distAfter >= distBefore });
  const nine = [row("R", 4, 3), row("U", 3, 2), row("F2", 2, 2), row("L", 2, 1), row("D", 1, 2), row("D'", 2, 1), row("B", 1, 0)];

  test("where it diverged: the first move that brought it no closer", () => {
    expect(divergence(nine)).toBe(2);
    expect(divergence([row("R", 1, 0)])).toBeNull();
    expect(divergence([])).toBeNull();
  });

  test("the repaired solution keeps your good moves and says which are whose", () => {
    expect(continued(["R", "U", "F2"], 2, "L D")).toEqual({
      tokens: ["R", "U", "L", "D"],
      steps: [{ from: 0, to: 2, label: "Your good start" }, { from: 2, to: 4, label: "Better from here" }],
    });
    expect(continued(["R"], 0, "L").steps).toEqual([{ from: 0, to: 1, label: "Better from the start" }]);
    // already solved there
    expect(continued(["R"], 1, "")).toEqual({ tokens: ["R"], steps: [{ from: 0, to: 1, label: "Your good start" }] });
  });

  const coachedOne = (alg: string, front?: string) => ({ tokens: alg.split(" "), alg, moves: 2, over: 0, effort: 1, reasons: [], steps: [], ...(front ? { front, frame: FRAMES[3] } : {}) });
  const compared = { closest: 1, divergedAt: 3, solutionFrom: 1, moves: 6, solved: true, right: false, advice: "Turn U instead." };
  const algs = (list: { tokens: string[]; front?: string }[]) => list.map((s) => `${s.front ?? ""} ${s.tokens.join(" ")}`.trim());

  test("no coach: yours repaired, then the shortest ones; each once", () => {
    const list = reviewSolutions({ repaired: continued(["L"], 1, "D"), optimal: ["R U", "L D", "F  B", ""] });
    expect(algs(list)).toEqual(["L D", "R U", "F B"]);
    expect(list[0].steps).toHaveLength(2);
  });

  test("a coach: only his, the one the advice is about first, same letters with another front kept apart", () => {
    const coached = [coachedOne("R U"), coachedOne("F D"), coachedOne("R U", "blue")];
    expect(algs(reviewSolutions({ coached, optimal: ["L D"] }))).toEqual(["R U", "F D", "blue R U"]);
    expect(algs(reviewSolutions({ coached, comparison: compared, optimal: [] }))).toEqual(["F D", "R U", "blue R U"]);
    expect(algs(reviewSolutions({ coached, comparison: { ...compared, right: true }, optimal: [] }))[0]).toBe("R U");
    expect(algs(reviewSolutions({ coached, comparison: { ...compared, divergedAt: null }, optimal: [] }))[0]).toBe("R U");
    expect(reviewSolutions({ coached, optimal: [] })[2].frame).toBe(FRAMES[3]);
  });

  test("the verdict in words", () => {
    expect(reviewVerdict({ made: 7, fewest: 4, analysis: nine })).toEqual({ title: "You took 7 moves, 4 would do", detail: "Your first 2 moves were right. Then F2 brought it no closer.", at: 2 });
    expect(reviewVerdict({ made: 5, fewest: 4, analysis: [row("U", 4, 4)] }).detail).toBe("Your first move, U, brought it no closer.");
    expect(reviewVerdict({ made: 1, fewest: 1, analysis: [] }).title).toBe("1 move, the fewest there are");
    expect(reviewVerdict({ made: 14, fewest: 0, analysis: [] }).title).toBe("You took 14 moves");
    expect(reviewVerdict({ made: 0, fewest: 5, analysis: [], preview: true }).title).toBe("5 moves from here");
  });

  test("the coach's verdict: his sentence, and his move found among the runs", () => {
    // R R U F: turn 3 (F) is the third move as shown
    const spans = reviewSpans(attempt(["R", "R", "U", "F"]));
    const say = (over = {}, made = 6) => reviewVerdict({ made, fewest: 4, analysis: nine, spans, comparison: { ...compared, ...over } });
    expect(say()).toEqual({ title: "You took 6 moves, 4 would do", detail: "Turn U instead.", at: 2 });
    expect(say({ divergedAt: 1 }).at).toBe(0);
    expect(say({ divergedAt: 4 }).at).toBeNull(); // stopped on the way: no move to mark
    expect(say({ right: true })).toEqual({ title: "You took 6 moves", detail: "Turn U instead.", at: null });
    expect(say({ right: true }, 4).title).toBe("4 moves, the fewest there are");
  });
});
