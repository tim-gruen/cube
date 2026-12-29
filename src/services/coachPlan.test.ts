import { beforeEach, expect, onTestFinished, setSystemTime, test } from "bun:test";
import "../testSetup";
import type { TrainerAttempt } from "../types/trainer";
import { COACH_KEY, addPastPlans, checkDay, coachProgressChanged, currentBlock, drillBlockOf, ensurePlan, levelFor, onCoachPlanChange, reloadCoach, setGoal, setMinutes, startPractice, today, todaysPlan } from "./coachPlan";
import { readFileSync } from "fs";
import { join } from "path";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { drillCase } from "../logic/caseStats";
import { clearVariantTimes, recordAttempt } from "./algorithmStore";
import type { SolveRecord } from "../types/solve";
import { current as focusSet, forgetFocusSolve, recordFocusSolve, rereadFocusSet, setOf, startBlockSet } from "./focusSet";
import type { SolveFacts } from "../logic/insights/types";
import { judged } from "../logic/focusSet/focusSet";
import { coachSolves } from "./coachData";
import { calmNow } from "./session";
import { deleteSolve, saveSolve } from "./solveStore";
import { saveTrainerAttempt } from "./trainerStore";
import type { StoredBlock, StoredPlan } from "../logic/coach/types";
import { attemptRecords } from "./db";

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

test("a drill counts what is saved after its start, and its case leads back to it", () => {
  const drill: StoredBlock = { ...cross, id: "t", skill: "drill:pll:T", spec: { type: "drill", kind: "pll", name: "T", maxMs: 2000 } };
  const variant = getDefaultVariant(drillCase("pll", "T")!)!.id;
  const turned = (time: number, hadErrors = false) => recordAttempt("pll", "T", variant, { time, hadErrors, source: "training" });
  turned(1);
  store({ day: today(), minutes: 30, level: 12, blocks: [{ ...drill, target: 3, base: { [variant]: 1 } }] });
  reloadCoach();
  expect([drillBlockOf("pll", "T"), drillBlockOf("pll", "Ga"), drillBlockOf("oll", "T")]).toEqual(["t", null, null]);
  turned(1.5);
  turned(1.5, true);
  coachProgressChanged();
  expect(todaysPlan()!.blocks[0]).toMatchObject({ done: 2, passed: 1 });
  turned(2.5);
  coachProgressChanged();
  expect(todaysPlan()!.blocks[0]).toMatchObject({ done: 3, passed: 1 });
  expect(drillBlockOf("pll", "T")).toBe("t");
});

test("the algorithm's times cleared in the middle of its drill: the next tries count", () => {
  const variant = getDefaultVariant(drillCase("pll", "T")!)!.id;
  const turned = () => (recordAttempt("pll", "T", variant, { time: 1, hadErrors: false, source: "training" }), coachProgressChanged());
  for (let i = 0; i < 6; i++) turned();
  store({ day: today(), minutes: 30, level: 12, blocks: [{ ...cross, id: "t", skill: "drill:pll:T", target: 5, spec: { type: "drill", kind: "pll", name: "T", maxMs: 2000 }, base: { [variant]: 5 } }] });
  reloadCoach();
  clearVariantTimes("pll", "T", variant);
  turned();
  turned();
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

test("practice started from a piece of advice counts as a block of today, and the day still gets its own plan", async () => {
  // opening a page is an event nobody hears here
  (globalThis as { window?: unknown }).window = Object.assign(new EventTarget(), { location: { hash: "" }, scrollTo: () => {} });
  onTestFinished(() => void delete (globalThis as { window?: unknown }).window);
  await startPractice({ id: "alg-wrong", kind: "pll", name: "T" }, "It goes wrong");
  expect(todaysPlan()!.blocks).toMatchObject([{ skill: "fix:pll:T", how: { id: "alg-wrong", name: "T" }, why: "It goes wrong", target: 15, need: 13 }]);
  expect(drillBlockOf("pll", "T")).toBe(todaysPlan()!.blocks[0].id);
  // any speed counts, a mistake does not
  const variant = getDefaultVariant(drillCase("pll", "T")!)!.id;
  recordAttempt("pll", "T", variant, { time: 9, hadErrors: false, source: "training" });
  recordAttempt("pll", "T", variant, { time: 1, hadErrors: true, source: "training" });
  coachProgressChanged();
  expect(todaysPlan()!.blocks[0]).toMatchObject({ done: 2, passed: 1 });
  // again: goes on with it
  await startPractice({ id: "alg-wrong", kind: "pll", name: "T" });
  expect(todaysPlan()!.blocks).toHaveLength(1);
  const p = ensurePlan([], null);
  expect(p.own).toBeUndefined();
  expect(p.blocks.map((b) => [b.skill, b.done])).toEqual([["fix:pll:T", 2], ["solves", 0]]);
  // with a plan it comes after what is there
  await startPractice({ id: "wrong-slot" });
  expect(todaysPlan()!.blocks.map((b) => b.skill)).toEqual(["fix:pll:T", "solves", "clean"]);
  expect(focusSet()?.block?.id).toBe(todaysPlan()!.blocks[2].id);
  // the exercises of the algorithm page: opened with their block, and every try counted once
  const opened: unknown[] = [];
  window.addEventListener("act-open-drill", (e) => opened.push((e as CustomEvent).detail));
  await startPractice({ id: "auf-last" });
  await startPractice({ id: "misread", kind: "pll", name: "Gc", did: "Ga" });
  const [turn, alike] = todaysPlan()!.blocks.slice(3);
  expect(opened).toMatchObject([{ exercise: "last-turn", block: turn.id }, { exercise: "alike", cases: ["Ga", "Gb", "Gc", "Gd"], block: alike.id }]);
  const tried = (x: Partial<TrainerAttempt>) => saveTrainerAttempt({ id: crypto.randomUUID(), endedAt: Date.now(), slot: "pll", face: "D", frameId: "D", scramble: "", moves: [], moveCount: 12, timeMs: 2000, execMs: 2000, targetLength: 0, optimalLength: 0, overhead: 0, isDNF: false, passed: true, ...x } as TrainerAttempt);
  tried({ type: "last-turn", caseName: "T" });
  tried({ type: "last-turn", caseName: "T", passed: false });
  tried({ type: "ll-alike", caseName: "Gb" });
  tried({ type: "ll-alike", caseName: "Gb", retry: true });
  tried({ type: "ll-alike", caseName: "Ja" });
  tried({ type: "alg-part", caseName: "T" });
  tried({ type: "alg-part", caseName: "Ga" });
  coachProgressChanged();
  expect(todaysPlan()!.blocks.map((b) => [b.skill, b.done, b.passed])).toEqual([["fix:pll:T", 3, 2], ["solves", 0, 0], ["clean", 0, 0], ["last-turn", 2, 1], ["alike:pll:Ga+Gc", 1, 1]]);
  todaysPlan()!.blocks.length = 3;
  // nothing in the app for it: nothing starts
  await startPractice({ id: "alg-wrong" });
  expect(todaysPlan()!.blocks).toHaveLength(3);
});

test("a fingertrick practised from the coach: opened with its turns, every repetition counted once", async () => {
  (globalThis as { window?: unknown }).window = Object.assign(new EventTarget(), { location: { hash: "" }, scrollTo: () => {} });
  onTestFinished(() => void delete (globalThis as { window?: unknown }).window);
  const opened: unknown[] = [];
  window.addEventListener("act-open-drill", (e) => opened.push((e as CustomEvent).detail));
  await startPractice({ id: "slow-turns", sequence: ["U2"], within: ["R", "U2", "R'"], turns: "double" });
  const [b] = todaysPlan()!.blocks;
  expect(b).toMatchObject({ skill: "turns:R U2 R'", title: "30 times R U2 R'", target: 30, need: 18, spec: { type: "turns", sequence: ["R", "U2", "R'"] } });
  expect(opened).toMatchObject([{ exercise: "turns", sequence: ["R", "U2", "R'"], block: b.id }]);
  const tried = (caseName: string, passed: boolean) => saveTrainerAttempt({ id: crypto.randomUUID(), endedAt: Date.now(), type: "turns", slot: "slow", caseName, face: "U", scramble: "", moves: [], moveCount: 3, timeMs: 900, targetLength: 0, optimalLength: 0, overhead: 0, isDNF: false, passed } as TrainerAttempt);
  tried("R U2 R'", true);
  tried("R U2 R'", false);
  tried("R U R'", true);
  coachProgressChanged();
  expect(todaysPlan()!.blocks[0]).toMatchObject({ done: 2, passed: 1 });
});

test("at the goal the plan is solves alone: done, it stays done", () => {
  store({ day: today(), minutes: 30, level: 12, blocks: [{ ...solves, startedAt: 1, done: 12, passed: 9 }] });
  reloadCoach();
  expect(ensurePlan([], null).blocks[0]).toMatchObject({ id: "y", done: 12 });
  store({ day: today(), minutes: 30, level: 12, blocks: [{ ...solves, why: "You are at your goal. Keep solving.", spec: { type: "solves", mark: "any", maxMs: 0 }, startedAt: 1, done: 12, passed: 12 }] });
  reloadCoach();
  expect(ensurePlan([], null).blocks[0]).toMatchObject({ id: "y", done: 12 });
  // before there is anything to go by, some more solves follow
  store({ day: today(), minutes: 30, level: 12, blocks: [{ ...solves, spec: { type: "solves", mark: "any", maxMs: 0 }, startedAt: 1, done: 12, passed: 12 }] });
  reloadCoach();
  expect(ensurePlan([], null).blocks[0]).toMatchObject({ done: 0, startedAt: null });
});

test("a timer block's set and the plan's count agree: solve, delete, reload, end, another day", () => {
  const fixtures = Object.values(JSON.parse(readFileSync(join(import.meta.dir, "../logic/insights/__fixtures__/solves.json"), "utf8")) as Record<string, SolveRecord>).filter((s) => s.method === "CFOP" && !s.isDNF);
  const block: StoredBlock = { ...solves, id: "flow", target: 3, need: 2, spec: { type: "solves", mark: "f2l_flow", maxMs: 700 }, startedAt: Date.now() - 1000 };
  // started earlier, still open: its solves must not go to it as well
  const normal: StoredBlock = { ...solves, startedAt: Date.now() - 5000 };
  store({ day: today(), minutes: 30, level: 12, blocks: [block, normal] });
  reloadCoach();
  rereadFocusSet();
  const ids: string[] = [];
  const solveOne = (i: number) => {
    const id = `block-${i}`;
    ids.push(id);
    saveSolve({ ...fixtures[i % fixtures.length], id, endedAt: Date.now() + i, excluded: undefined });
    recordFocusSolve({ id } as SolveFacts);
    coachProgressChanged();
  };
  const agree = (done: number) => {
    const b = todaysPlan()!.blocks[0];
    expect(b.done).toBe(done);
    expect([judged(focusSet()!).length, judged(focusSet()!).filter((r) => r.pass).length]).toEqual([b.done, b.passed]);
    expect(todaysPlan()!.blocks[1].done).toBe(0);
  };
  try {
    startBlockSet(todaysPlan()!.blocks[0], 12);
    agree(0);
    solveOne(0);
    solveOne(1);
    agree(2);
    deleteSolve(ids[1]);
    forgetFocusSolve(ids[1]);
    coachProgressChanged();
    agree(1);
    reloadCoach();
    rereadFocusSet();
    agree(1);
    solveOne(2);
    solveOne(3);
    agree(3);
    expect(focusSet()!.endedAt).not.toBeNull();
    // tomorrow's page has no such block
    setSystemTime(Date.now() + 2 * 86_400_000);
    checkDay();
    expect(focusSet()).toBeNull();
  } finally {
    setSystemTime();
    checkDay();
    ids.forEach(deleteSolve);
  }
});

test("the last slow solve keeps its verdict when the solves at full speed begin with it", () => {
  const fixture = Object.values(JSON.parse(readFileSync(join(import.meta.dir, "../logic/insights/__fixtures__/solves.json"), "utf8")) as Record<string, SolveRecord>).find((s) => s.method === "CFOP" && !s.isDNF)!;
  const slow: StoredBlock = { ...solves, id: "slow", title: "4 slow solves", target: 1, need: 1, spec: { type: "solves", mark: "f2l_inside", maxMs: 0 }, startedAt: Date.now() - 1000 };
  const fast: StoredBlock = { ...slow, id: "fast", title: "4 timed solves", target: 4, startedAt: null };
  store({ day: today(), minutes: 30, level: 12, blocks: [slow, fast] });
  reloadCoach();
  startBlockSet(slow, 12);
  try {
    saveSolve({ ...fixture, id: "last-slow", endedAt: Date.now(), excluded: true });
    // counted, and the next set begun, before the page has told this one
    coachProgressChanged();
    startBlockSet({ ...fast, startedAt: Date.now() + 1 }, 12);
    expect(focusSet()!.block!.id).toBe("fast");
    expect(setOf("last-slow")).toMatchObject({ block: { id: "slow" }, results: [{ solveId: "last-slow" }] });
    expect(setOf("another")).toBeNull();
  } finally {
    deleteSolve("last-slow");
  }
});

test("solves that are slow on purpose stay out of what counts, and count for their own set", () => {
  const fixture = Object.values(JSON.parse(readFileSync(join(import.meta.dir, "../logic/insights/__fixtures__/solves.json"), "utf8")) as Record<string, SolveRecord>).find((s) => s.method === "CFOP" && !s.isDNF)!;
  const slow: StoredBlock = { ...solves, id: "slow", title: "8 slow solves", target: 8, need: 5, spec: { type: "solves", mark: "f2l_inside", maxMs: 0 }, startedAt: Date.now() - 1000 };
  const before: StoredBlock = { ...solves, id: "before", startedAt: Date.now() - 60_000 };
  store({ day: today(), minutes: 30, level: 12, blocks: [before, slow] });
  reloadCoach();
  const save = (id: string, endedAt: number) => saveSolve({ ...fixture, id, endedAt, excluded: true });
  try {
    expect(calmNow()).toBe("slow");
    save("slow-1", Date.now());
    // left out by hand in the set before: it stays nobody's
    save("slow-2", Date.now() - 30_000);
    coachProgressChanged();
    expect(todaysPlan()!.blocks.map((b) => b.done)).toEqual([0, 1]);
    expect(coachSolves().some((s) => s.id.startsWith("slow-"))).toBe(false);
  } finally {
    ["slow-1", "slow-2"].forEach(deleteSolve);
  }
});

test("solves for the cross do not count for a running block of timed solves", () => {
  const fixture = Object.values(JSON.parse(readFileSync(join(import.meta.dir, "../logic/insights/__fixtures__/solves.json"), "utf8")) as Record<string, SolveRecord>).find((s) => s.method === "CFOP" && !s.isDNF)!;
  store({ day: today(), minutes: 30, level: 12, blocks: [{ ...solves, startedAt: Date.now() - 60_000 }] });
  reloadCoach();
  try {
    saveSolve({ ...fixture, id: "for-cross", endedAt: Date.now() - 1000, crossPractice: { length: 6, face: "U" } });
    coachProgressChanged();
    expect(todaysPlan()!.blocks[0].done).toBe(0);
    saveSolve({ ...fixture, id: "timed", endedAt: Date.now() });
    coachProgressChanged();
    expect(todaysPlan()!.blocks[0].done).toBe(1);
  } finally {
    ["for-cross", "timed"].forEach(deleteSolve);
  }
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

test("another computer's plans: only of days that are over and have none here; today's plan, goal and own days stay", () => {
  const plan = (day: string, done: number, level = 12): StoredPlan => ({ day, minutes: 30, level: level as never, blocks: [{ ...cross, startedAt: 1, done }] });
  const mine = plan("2026-01-02", 3);
  localStorage.setItem(COACH_KEY, JSON.stringify({ v: 1, goal: 12, minutes: 30, plans: [mine, plan(today(), 2)] }));
  const before = todaysPlan()!.blocks[0].done;
  const theirs = { v: 1, goal: 10, minutes: 45, plans: [plan("2026-01-01", 5), plan("2026-01-02", 9), plan("2026-01-03", 0), plan(today(), 8), plan("2999-01-01", 8), { day: "x" }, null] };
  expect(addPastPlans(theirs)).toBe(1);
  expect(addPastPlans(theirs)).toBe(0);
  const now = JSON.parse(localStorage.getItem(COACH_KEY)!);
  expect(now.plans.map((p: StoredPlan) => [p.day, p.blocks[0].done])).toEqual([["2026-01-01", 5], ["2026-01-02", 3], [today(), before]]);
  expect([now.goal, now.minutes]).toEqual([12, 30]);
  for (const odd of [null, 3, {}, { plans: 1 }]) expect(addPastPlans(odd)).toBe(0);
});

test("tries from another computer do not count for a block here", () => {
  store({ day: today(), minutes: 30, level: 12, blocks: [cross] } as unknown as StoredPlan);
  const real = attemptRecords.isFromElsewhere;
  onTestFinished(() => void (attemptRecords.isFromElsewhere = real));
  attemptRecords.isFromElsewhere = () => true;
  attempt();
  coachProgressChanged();
  expect(todaysPlan()!.blocks[0].done).toBe(0);
  attemptRecords.isFromElsewhere = real;
  coachProgressChanged();
  expect(todaysPlan()!.blocks[0].done).toBe(1);
});
