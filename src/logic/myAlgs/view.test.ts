import { expect, it } from "bun:test";
import type { LearnedCase } from "./learn";
import { type AlgCost, costId, placeIn } from "./costs";
import { costCells, costSentence, countsOf, dearest, linesOf, unseenOf } from "./view";

const c = (kind: LearnedCase["kind"], name: string, confidence: LearnedCase["confidence"], slot?: LearnedCase["slot"]): LearnedCase => ({ id: `${kind}|${name}|${slot}`, kind, name, slot, seen: 1, last: 0, ways: [], messy: 0, wrong: 0, confidence, main: null, chosen: null });
const all = [c("f2l", "F2L 10", "sure", "BL"), c("af2l", "AF2L 1", "once", "FR"), c("f2l", "F2L 2", "varies", "FL"), c("f2l", "F2L 10", "few", "FR"), c("oll", "OLL 1", "sure")];

it("a case once, with a line a slot, in the order of the set", () => {
  expect(linesOf(all, "f2l", "all").map((r) => [r.name, r.lines.map((l) => l.slot)])).toEqual([["F2L 2", ["FL"]], ["F2L 10", ["FR", "BL"]], ["AF2L 1", ["FR"]]]);
  expect(linesOf(all, "f2l", "same").map((r) => r.lines.length)).toEqual([1]);
});
it("counts, and what never came", () => {
  expect(countsOf(all, "f2l", ["F2L 1", "F2L 2", "F2L 10"])).toEqual({ all: 4, same: 1, open: 3, unseen: 1 });
  expect(unseenOf(all, "f2l", ["F2L 1", "F2L 2"], new Map([["F2L 1", 2]]))).toEqual([]);
  expect(unseenOf(all, "oll", ["OLL 1", "OLL 2"])).toEqual(["OLL 2"]);
});

const cost = (over: Partial<AlgCost>): AlgCost => ({ kind: "oll", name: "OLL 1", key: "k", n: 8, timed: 8, failures: 0, usualMs: 1900, fairMs: 1500, slow: false, failing: false, late: false, lateMs: 0, known: 0, loss: 1, most: null, ...over });
const RB = "R' U2 R U2 R' F R U R' U' R' F' R2";
it("the dearest first, those nothing is known of last", () => {
  const costs = new Map([cost({ kind: "f2l", name: "F2L 10", most: "slow" }), cost({ kind: "f2l", name: "F2L 2" })].map((x) => [costId(x), x]));
  expect(linesOf(all, "f2l", "all", costs).map((r) => r.name)).toEqual(["F2L 10", "F2L 2", "AF2L 1"]);
  expect(dearest(costs).map((x) => x.name)).toEqual(["F2L 10"]);
});
it("a sentence for each, with the turn if it is known", () => {
  const wrong = { failing: true, failures: 5, n: 9, most: "failing" as const };
  expect(costSentence(cost({ name: "OLL 3", ...wrong, wrongAt: { alg: "r U r' R U R' U' r U' r'", token: 3 } }), "(U2) r U r' R U R' U' r U' r'")).toEqual({ at: 4, text: "OLL 3 went wrong 5 of 9 times, mostly at turn 5: after r U r' comes R." });
  expect(costSentence(cost({ kind: "pll", name: "F", slow: true, most: "slow" }), RB).text).toBe("PLL F usually takes you 1.90 s, 1.50 s would be fair.");
  expect(costSentence(cost({ kind: "pll", name: "Y", late: true, lateMs: 250, most: "late" }), RB).text).toBe("You see PLL Y 0.25 s later than your other PLLs.");
  expect(costSentence(cost({ kind: "f2l", name: "F2L 7", ...wrong, undone: true }), "R U R'")).toEqual({ text: "F2L 7 went wrong 5 of 9 times, mostly with turns you made and took back." });
});
it("a time is said only of the algorithm in the row, and not after one time", () => {
  expect(costCells(cost({ slow: true }), { key: "k" })).toMatchObject({ usual: "1.90 s", fair: "1.50 s", slow: true, wrong: "" });
  expect(costCells(cost({ slow: true }), { key: "other" })).toMatchObject({ usual: "", slow: false });
  expect(costCells(cost({ timed: 1 }), { key: "k" })).toMatchObject({ usual: "" });
});
it("a turn is found again in another writing, not in another algorithm", () => {
  expect(placeIn("R U2 R'", { alg: "R U R'", token: 2 })).toBeNull();
  expect(placeIn("y F U F' y'", { alg: "R U R'", token: 2 })).toBe(3);
});
