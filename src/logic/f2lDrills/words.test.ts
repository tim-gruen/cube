import { expect, test } from "bun:test";
import type { PairRead } from "./read";
import { factText, lessonHead, markText, missedF2l, resultText, taskText } from "./words";

test("the task in a cuber's words", () => {
  expect(taskText(["FR", "FL", "BR", "BL"])).toBe("Solve all four pairs.");
  expect(taskText(["BR"])).toBe("Solve the back right pair.");
  expect(taskText(["BL", "BR"])).toBe("Solve both back pairs.");
  expect(taskText(["FR", "BL"])).toBe("Solve the front right and the back left pair.");
  expect(taskText(["FR", "FL", "BR"])).toBe("Solve all pairs but the back left one.");
});
test("the large number is the one the block judges", () => {
  const a = { timeMs: 21_340, moveCount: 47, isDNF: false };
  expect(resultText(a, { mark: "moves", max: 46 })).toEqual({ big: "47 turns", passed: false, why: "Not passed, 1 more than 46." });
  expect(resultText(a, { mark: "moves", max: 47 }).passed).toBe(true);
  expect(resultText({ ...a, timeMs: 7_900 }, { mark: "time", max: 7_500 })).toMatchObject({ big: "7.9\u00a0s", passed: false, why: "Not passed, 0.4\u00a0s over 7.5\u00a0s." });
  expect(resultText({ ...a, hintUsed: true }, { mark: "moves", max: 60 }).passed).toBe(false);
  expect(resultText(a, null).passed).toBeNull();
  expect(markText({ mark: "moves", max: 46 })).toContain("No clock");
});
const pair = (x: Partial<PairRead>): PairRead => ({ n: 1, used: 7, stopMs: 0, lost: [], rotated: false, own: [], worth: false, way: { caseId: null, written: "R U R'", tokens: ["R", "U", "R'"] }, slot: "FR", ...x }) as PairRead;
test("one fact, about what the block is about", () => {
  const pairs = [pair({}), pair({ n: 2, stopMs: 1300, used: 12, worth: true, own: Array(12).fill("U") })];
  expect(factText(pairs, "pair-stop")).toBe("You stopped for 1.3\u00a0s inside the last pair.");
  expect(factText([pair({})], "pair-stop")).toBe("You did not stop inside a pair.");
  expect(factText(pairs, "undo-inside")).toBe("You took nothing back.");
  expect(factText(pairs, "f2l-moves")).toBe("The last pair took 12 turns. There is a way in 3.");
  expect(factText([pair({})], "f2l-moves")).toBe("No pair had a clearly shorter way.");
  expect(factText([pair({})], "slot-slow")).toBeNull();
  expect(lessonHead(pairs[1], 2)).toBe("Last pair: 12 turns. This does it in 3.");
});

test("a way has as many turns as it is written with: M is one, turning the whole cube none", () => {
  const m = pair({ n: 2, used: 16, worth: true, own: Array(16).fill("R"), way: { caseId: "F2L 25", written: "R' U M U' R U M'", tokens: Array(9).fill("R") } });
  expect(lessonHead(m, 4)).toBe("Second pair: 16 turns. This does it in 7.");
  expect(factText([m], "f2l-moves")).toBe("This pair took 16 turns. There is a way in 7.");
  expect(lessonHead(pair({ used: 12, way: { caseId: null, written: "y R' U' R", tokens: ["B'", "U'", "B"] } }), 1)).toBe("This pair: 12 turns. This does it in 3.");
});

test("missed: over the block's mark or given up, and only in a block", () => {
  const a = { timeMs: 9_000, moveCount: 30, isDNF: false };
  expect(missedF2l(a, { mark: "moves", max: 33 })).toBe(false);
  expect(missedF2l({ ...a, moveCount: 34 }, { mark: "moves", max: 33 })).toBe(true);
  expect(missedF2l({ ...a, moveCount: 4, isDNF: true }, { mark: "moves", max: 33 })).toBe(true);
  expect(missedF2l({ ...a, isDNF: true }, null)).toBe(false);
});
