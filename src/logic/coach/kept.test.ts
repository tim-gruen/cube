import { expect, test } from "bun:test";
import "../../testSetup";
import { TEST, TEST_AFTER, lostSkills, testFor } from "./kept";
import { type LADDERS, familyOf, stepOf } from "./ladder";
import type { SkillId, StoredBlock, StoredPlan } from "./types";

const day = (n: number) => new Date(Date.parse("2026-12-01") + n * 86_400_000).toISOString().slice(0, 10);
const block = (x: Partial<StoredBlock>): StoredBlock => ({ id: "b", skill: "first-pair", part: "f2l_wait", title: "15 crosses with the first pair", why: "", goal: "First pair within 1.0 s of it, in 9 of 15", target: 15, need: 9, minutes: 12, spec: { type: "cross-pair", level: 4, bottom: "U", maxPauseMs: 500, maxWaitMs: 1000 }, startedAt: 1, done: 15, passed: 10, ...x });
const plan = (n: number, ...blocks: StoredBlock[]): StoredPlan => ({ day: day(n), minutes: 30, level: 12, blocks });

test("a passed skill is tested once, a week after its last practice, with the mark it was passed at", () => {
  const past = [plan(0, block({ passed: 3 })), plan(1, block({}))];
  expect(testFor(past, day(1 + TEST_AFTER - 1), [])).toBeNull();
  const t = testFor(past, day(1 + TEST_AFTER), [])!;
  expect(t).toMatchObject({ test: true, target: 5, need: 3, title: "5 crosses with the first pair", goal: "First pair within 1.0 s of it, in 3 of 5", spec: { maxWaitMs: 1000 } });
  // what is practised today anyway is not tested; what was not passed has nothing to keep
  expect(testFor(past, day(8), ["first-pair"])).toBeNull();
  expect(testFor([plan(0, block({ passed: 3 }))], day(9), [])).toBeNull();
  // once
  const tested = (passed: number) => [...past, plan(8, { ...t, startedAt: 1, done: 5, passed })];
  expect(testFor(tested(4), day(9), [])).toBeNull();
  // kept, or back in the plan until it is practised again
  expect(lostSkills(tested(4), day(9)).size).toBe(0);
  expect([...lostSkills(tested(1), day(9))]).toEqual([["first-pair", 7]]);
  expect(lostSkills([...tested(1), plan(9, block({}))], day(10)).size).toBe(0);
});

test("five tries tell 7 in 10 from 3 in 10, mostly", () => {
  const C = [1, 5, 10, 10, 5, 1];
  const passes = (p: number) => C.reduce((a, c, k) => a + (k >= TEST.need ? c * p ** k * (1 - p) ** (TEST.tries - k) : 0), 0);
  expect(passes(0.7)).toBeGreaterThan(5 / 6);
  expect(passes(0.3)).toBeLessThan(1 / 6);
});

test("steps before a skill: up after two passed days, down after a poor one, all of them one weakness", () => {
  const ladders = [["two-pairs", "first-pair", "lookahead"]] as unknown as typeof LADDERS;
  const did = (n: number, skill: SkillId, passed: number) => plan(n, block({ skill, passed }));
  const step = (...h: StoredPlan[]) => stepOf("lookahead", h, ladders);
  expect(step()).toBe("two-pairs");
  expect(step(did(0, "two-pairs", 10))).toBe("two-pairs");
  expect(step(did(0, "two-pairs", 10), did(1, "two-pairs", 9))).toBe("first-pair");
  expect(step(did(0, "two-pairs", 10), did(1, "two-pairs", 9), did(2, "first-pair", 2))).toBe("two-pairs");
  expect([familyOf("two-pairs", ladders), familyOf("cross", ladders)]).toEqual(["lookahead", "cross"]);
  expect(stepOf("cross", [], ladders)).toBe("cross");
});
