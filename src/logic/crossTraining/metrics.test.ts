import { describe, expect, test } from "bun:test";
import type { TrainerAttempt } from "../../types/trainer";
import { metricsOf } from "./metrics";

const base = { id: "a", endedAt: 1, type: "cross", face: "U", targetLength: 5, scramble: "", timeMs: 2000, execMs: 2000, planMs: 6000, moves: [], moveCount: 6, optimalLength: 5, overhead: 1, longestPauseMs: 300, isDNF: false, trainMode: "plan" } as unknown as TrainerAttempt;
const names = (over: Partial<TrainerAttempt>, plan = true) => metricsOf([{ ...base, ...over }], plan).map((m) => m.name);
const firstPair = { crossTurns: 6, crossMoves: 6, crossMs: 1500, slots: ["FR"], startTurn: 7, waitMs: 400 } as TrainerAttempt["firstPair"];
const secondPair = { firstTurns: 12, slots: ["FL"], startTurn: 13, waitMs: 500 };

describe("the numbers under the exercise", () => {
  test("only what is judged there", () => {
    expect(names({ follow: { slot: "FR", asked: "corner", right: true } })).toEqual([]);
    expect(names({})).toEqual(["Longest stop", "Extra moves"]);
    expect(names({ planSeconds: 15 })).toEqual(["Longest stop", "Extra moves", "Planning"]);
    expect(names({ firstPair })).toEqual(["Wait before the pair", "Longest stop in the cross", "Extra moves"]);
    expect(names({ firstPair, secondPair })).toEqual(["Wait before the first pair", "Wait before the second pair", "Longest stop in the cross"]);
  });
  test("without a pass mark the times are shown as before", () => {
    expect(names({ trainMode: "free" }, false)).toEqual(["Looking", "Turning", "Extra moves"]);
    expect(names({ trainMode: "free", firstPair }, false)).toEqual(["Looking", "Turning", "Wait before the pair"]);
    expect(names({ trainMode: "free", optimalLength: 0 }, false)).toEqual(["Looking", "Turning", "Moves"]);
  });
});
