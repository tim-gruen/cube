import { beforeEach, expect, test } from "bun:test";
import "../testSetup";
import type { StoredBlock, StoredPlan } from "../logic/coach/types";
import { COACH_KEY, reloadCoach, today } from "./coachPlan";
import { subjectNow } from "./coachSubject";

const solves = { id: "s", skill: "solves", part: null, title: "", why: "", goal: "", target: 8, need: 4, minutes: 7, spec: { type: "solves", mark: "any" }, startedAt: null, done: 0, passed: 0 } as unknown as StoredBlock;
const cross: StoredBlock = { ...solves, id: "c", skill: "cross", part: "cross", why: "You stop inside the cross for 1.4 s.", how: { id: "cross-stops" }, spec: { type: "cross", level: 5, bottom: "U", maxPauseMs: 400, maxMoves: 6 } };
const cases: StoredBlock = { ...solves, id: `${today()}-cases-f2l-cases`, skill: "f2l-cases", part: "f2l_turn", spec: { type: "f2l-cases", bottom: "U" } };
const store = (blocks: StoredBlock[], own?: true) => {
  const plan: StoredPlan = { day: today(), minutes: 30, level: 12, blocks, ...(own && { own }) };
  localStorage.setItem(COACH_KEY, JSON.stringify({ v: 1, goal: null, minutes: 30, plans: [plan] }));
  reloadCoach();
  return plan;
};
beforeEach(() => {
  localStorage.clear();
  reloadCoach();
});

test("the Solve page speaks about what today's plan is about, not about the cases that come back beside it", () => {
  expect(subjectNow()).toBeNull();
  store([{ ...cross, id: "t", test: true } as StoredBlock, cross, solves, cases]);
  expect(subjectNow()).toMatchObject({ id: "cross_wait", what: cross.why, how: { id: "cross-stops" } });
});

test("solves alone say that nothing stands out; the first plans and blocks started by hand say nothing", () => {
  store([{ ...solves, why: "You are at your goal. Keep solving." }]);
  expect(subjectNow()).toBe("nothing");
  store([solves]);
  expect(subjectNow()).toBeNull();
  store([cross], true);
  expect(subjectNow()).toBeNull();
});
