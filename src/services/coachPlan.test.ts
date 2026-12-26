import { beforeEach, expect, setSystemTime, test } from "bun:test";
import "../testSetup";
import type { TrainerAttempt } from "../types/trainer";
import { COACH_KEY, checkDay, coachProgressChanged, currentBlock, ensurePlan, levelFor, onCoachPlanChange, reloadCoach, setGoal, setMinutes, today, todaysPlan } from "./coachPlan";
import { saveTrainerAttempt } from "./trainerStore";
import type { StoredBlock, StoredPlan } from "../logic/coach/types";

const cross: StoredBlock = { id: "x", skill: "cross", part: "cross", title: "15 crosses", why: "", goal: "", target: 2, need: 1, minutes: 8, spec: { type: "cross", level: 5, bottom: "U", maxPauseMs: 400, maxMoves: 8 }, startedAt: Date.now() - 1000, done: 0, passed: 0 };
const solves: StoredBlock = { ...cross, id: "y", skill: "solves", part: null, title: "12 normal solves", target: 12, need: 6, spec: { type: "solves", mark: "time", maxMs: 15000 }, startedAt: null };
const store = (plan: StoredPlan) => localStorage.setItem(COACH_KEY, JSON.stringify({ v: 1, goal: null, minutes: 30, plans: [plan] }));
const attempt = () => saveTrainerAttempt({ id: crypto.randomUUID(), endedAt: Date.now(), type: "cross", face: "U", targetLength: 5, timeMs: 1500, moveCount: 6, moves: [], isDNF: false } as unknown as TrainerAttempt);

beforeEach(() => {
  localStorage.clear();
  reloadCoach();
});

test("the goal: sub-12, there already sub-10, far above it the next step, or the chosen one", () => {
  expect([levelFor(null, null), levelFor(null, 15300), levelFor(null, 11800), levelFor(null, 24000), levelFor(15, 11000)]).toEqual([12, 12, 10, 20, 15]);
});

test("the started block counts saved attempts, tells its listeners, and ends when done", () => {
  store({ day: today(), minutes: 30, level: 12, blocks: [cross, solves] });
  reloadCoach();
  expect(currentBlock()).toMatchObject({ id: "x", target: 2, done: 0, passed: 0 });
  let heard = 0;
  const off = onCoachPlanChange(() => heard++);
  attempt();
  coachProgressChanged();
  coachProgressChanged();
  expect(heard).toBe(1);
  expect(currentBlock()).toMatchObject({ done: 1, passed: 1 });
  attempt();
  coachProgressChanged();
  off();
  expect(currentBlock()).toBeNull();
  // kept over a reload
  reloadCoach();
  expect(todaysPlan()!.blocks[0]).toMatchObject({ done: 2, passed: 2 });
});

test("one plan a day; other minutes or another goal keep what was started; broken storage is an empty start", async () => {
  localStorage.setItem(COACH_KEY, "{broken");
  reloadCoach();
  const p = ensurePlan([], null);
  expect(p.blocks.map((b) => b.skill)).toEqual(["solves"]);
  expect(ensurePlan([], null)).toBe(p);
  store({ day: today(), minutes: 30, level: 12, blocks: [cross, solves] });
  reloadCoach();
  setMinutes(45);
  setGoal(10);
  const q = ensurePlan([], null);
  expect(q.blocks[0].id).toBe("x");
  expect([q.minutes, q.level]).toEqual([45, 10]);
  await Promise.resolve();
  expect(JSON.parse(localStorage.getItem(COACH_KEY)!).plans).toHaveLength(1);
});

test("at the goal the plan is solves alone: done, it stays done", () => {
  store({ day: today(), minutes: 30, level: 12, blocks: [{ ...solves, startedAt: 1, done: 12, passed: 9 }] });
  reloadCoach();
  expect(ensurePlan([], null).blocks[0]).toMatchObject({ id: "y", done: 12 });
  // before there is anything to go by, some more solves follow
  store({ day: today(), minutes: 30, level: 12, blocks: [{ ...solves, spec: { type: "solves", mark: "any", maxMs: 0 }, startedAt: 1, done: 12, passed: 12 }] });
  reloadCoach();
  expect(ensurePlan([], null).blocks[0]).toMatchObject({ done: 0, startedAt: null });
});

test("a block being practised at the end of the day goes on counting, until half an hour without a try", () => {
  const night = new Date(2026, 5, 10, 3, 50).getTime();
  const min = 60_000;
  try {
    setSystemTime(night);
    store({ day: today(), minutes: 30, level: 12, blocks: [{ ...cross, target: 5, startedAt: night - 60 * min }, solves] });
    reloadCoach();
    const yesterday = today();
    attempt();
    coachProgressChanged();
    setSystemTime(night + 20 * min);
    expect(today()).not.toBe(yesterday);
    attempt();
    coachProgressChanged();
    expect(currentBlock()).toMatchObject({ id: "x", done: 2 });
    // the page does not make a new plan in the middle of it
    expect(ensurePlan([], null).day).toBe(yesterday);
    setSystemTime(night + 45 * min);
    attempt();
    coachProgressChanged();
    expect(currentBlock()).toMatchObject({ done: 3 });
    setSystemTime(night + 80 * min);
    expect(currentBlock()).toBeNull();
    attempt();
    coachProgressChanged();
    expect(ensurePlan([], null).day).toBe(today());
    expect(JSON.parse(localStorage.getItem(COACH_KEY)!).plans[0].blocks[0].done).toBe(3);
  } finally {
    setSystemTime();
    checkDay();
  }
});

test("a page left open over night hears that the day is over, once", () => {
  let heard = 0;
  const off = onCoachPlanChange(() => heard++);
  try {
    checkDay();
    expect(heard).toBe(0);
    setSystemTime(Date.now() + 86_400_000);
    checkDay();
    checkDay();
    expect(heard).toBe(1);
  } finally {
    off();
    setSystemTime();
    checkDay();
  }
});
