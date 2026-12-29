import { expect, it } from "bun:test";
import type { LearnedCase } from "./learn";
import { countsOf, linesOf, unseenOf } from "./view";

const c = (kind: LearnedCase["kind"], name: string, confidence: LearnedCase["confidence"], slot?: LearnedCase["slot"]): LearnedCase => ({ id: `${kind}|${name}|${slot}`, kind, name, slot, seen: 1, last: 0, ways: [], messy: 0, confidence, main: null, chosen: null });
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
