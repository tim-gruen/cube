import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import "../testSetup";
import type { StoredBlock, StoredPlan } from "../logic/coach/types";
import type { TrainerAttempt } from "../types/trainer";
import { COACH_KEY, coachProgressChanged, readOtherTab, reloadCoach, today, todaysBlock, todaysPlan } from "./coachPlan";
import { answerQuestion, end, goOn, leave, resetSession, sessionMoment, sessionState, startSession } from "./session";
import { saveTrainerAttempt } from "./trainerStore";

const cross: StoredBlock = { id: "x", skill: "cross", part: "cross", title: "20 crosses", why: "", goal: "No stop", target: 20, need: 16, minutes: 11, spec: { type: "cross", level: 5, bottom: "U", maxPauseMs: 500, maxMoves: 8 }, startedAt: null, done: 0, passed: 0 };
const solves: StoredBlock = { ...cross, id: "y", skill: "solves:cross_flow", title: "15 timed solves", why: "The cue of the plan.", target: 15, need: 11, spec: { type: "solves", mark: "cross_flow", maxMs: 300 } };
const store = (blocks: StoredBlock[], x: Partial<StoredPlan> = {}) => {
  localStorage.setItem(COACH_KEY, JSON.stringify({ v: 1, goal: 12, minutes: 30, plans: [{ day: today(), minutes: 30, level: 12, blocks, ...x }] }));
  reloadCoach();
  resetSession();
};
const settle = () => new Promise((r) => setTimeout(r, 5));
let at = 0;
async function tryCross(passed: boolean, level = 5) {
  // each try after the one before, and after a change of the mark
  at = Math.max(at + 1, Date.now());
  while (Date.now() < at + 2) await new Promise((r) => setTimeout(r, 1));
  saveTrainerAttempt({ id: crypto.randomUUID(), endedAt: Date.now(), type: "cross", face: "U", targetLength: level, timeMs: 1500, moveCount: 6, moves: [], longestPauseMs: passed ? 100 : 900, isDNF: false } as unknown as TrainerAttempt);
  coachProgressChanged();
  await settle();
}
const opened: { type: string; detail: unknown }[] = [];

beforeEach(() => {
  const w = Object.assign(new EventTarget(), { location: { hash: "" }, scrollTo: () => {} });
  (globalThis as { window?: unknown }).window = w;
  opened.length = 0;
  for (const type of ["act-open-tab", "act-open-trainer"]) w.addEventListener(type, (e) => opened.push({ type, detail: (e as CustomEvent).detail }));
  localStorage.clear();
});
afterEach(() => leave());
afterAll(() => void delete (globalThis as { window?: unknown }).window);

test("one start: warm-up first, then the drill, the question, and the solves with what the answer says", async () => {
  store([cross, solves]);
  expect(sessionState(todaysPlan()!)).toBe("new");
  await startSession();
  expect(todaysPlan()!.blocks.map((b) => b.skill)).toEqual(["solves:warm-up", "cross", "solves:cross_flow"]);
  expect(opened.at(-1)).toEqual({ type: "act-open-tab", detail: "solve" });
  // the warm-up is over (counted from solves elsewhere)
  Object.assign(todaysPlan()!.blocks[0], { done: 3, passed: 3, lastAt: Date.now() });
  await tryCross(true); // tells everyone; a cross before its block has begun is nobody's
  expect(todaysPlan()!.blocks[1].done).toBe(0);
  end();
  expect(sessionMoment()!.kind).toBe("end");
  leave();
  // gone on with: the drill, nothing twice
  await startSession();
  expect(todaysPlan()!.blocks).toHaveLength(3);
  expect(opened.at(-1)).toMatchObject({ type: "act-open-trainer", detail: { type: "cross", level: 5, block: { id: "x" } } });
  for (let i = 0; i < 20; i++) await tryCross(i % 3 > 0);
  const m = sessionMoment()!;
  expect(m).toMatchObject({ kind: "question", reached: "13 of 20 crosses without a stop over 0.5 s, in at most 8 turns." });
  if (m.kind !== "question") throw new Error();
  answerQuestion(m.choices[1]);
  expect(sessionMoment()).toMatchObject({ kind: "next", said: "Take longer to plan. Speed comes back by itself.", next: { title: "15 timed solves", think: "Use the whole inspection: start when you know the last turn of the cross." } });
  expect(todaysPlan()!.session).toMatchObject({ asked: "x", answer: { skill: "cross", id: "unfinished" } });
  // a reload here loses nothing but the screen
  reloadCoach();
  resetSession();
  expect(sessionMoment()).toBeNull();
  expect(sessionState(todaysPlan()!)).toBe("open");
  await startSession();
  expect(todaysPlan()!.blocks[2].startedAt).not.toBeNull();
}, 120_000);

test("a skipped question costs nothing; stopping keeps the plan open for today", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, target: 10, need: 8 }, solves], { session: { startedAt: Date.now() - 1000 } });
  for (let i = 0; i < 10; i++) await tryCross(i % 2 > 0);
  expect(sessionMoment()!.kind).toBe("question");
  answerQuestion(null);
  expect(sessionMoment()).toMatchObject({ kind: "next", said: "", next: { think: "The cue of the plan." } });
  expect(todaysPlan()!.session!.answer).toBeUndefined();
  end();
  expect(todaysPlan()!.session!.endedAt).toBeGreaterThan(0);
  goOn();
  expect(sessionMoment()).toBeNull();
  expect(opened.at(-1)).toEqual({ type: "act-open-tab", detail: "coach" });
  expect(sessionState(todaysPlan()!)).toBe("open");
}, 120_000);

test("blocks started one by one are no session: nothing takes over the screen", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, target: 2, need: 1 }, solves]);
  await tryCross(true);
  await tryCross(true);
  expect(todaysPlan()!.blocks[0].done).toBe(2);
  expect(sessionMoment()).toBeNull();
}, 120_000);

test("too hard after eight: one step easier, said once, counted from there, and the page is told", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000 }, solves], { session: { startedAt: Date.now() - 1000 } });
  for (let i = 0; i < 7; i++) await tryCross(i === 3);
  expect(todaysPlan()!.blocks[0].changed).toBeUndefined();
  opened.length = 0;
  await tryCross(false);
  const b = todaysPlan()!.blocks[0];
  expect(b).toMatchObject({ done: 8, passed: 1, need: 11, spec: { level: 4 }, changed: { done: 8, passed: 1, harder: false } });
  expect(b.goal).toBe("No stop over 0.5 s and at most 8 turns, in 10 of 12");
  expect(todaysBlock("x")!.note).toBe("Only 1 of 8 passed. From now on the crosses are one turn shorter.");
  expect(opened).toMatchObject([{ type: "act-open-trainer", detail: { level: 4, block: { id: "x", again: true } } }]);
  // an old length does not count any more, the new one does, and the sentence has been said
  await tryCross(true, 5);
  expect(todaysPlan()!.blocks[0].done).toBe(8);
  for (let i = 0; i < 12; i++) await tryCross(i > 0, 4);
  expect(todaysBlock("x")!.note).toBeUndefined();
  // once a block only
  expect(todaysPlan()!.blocks[0]).toMatchObject({ done: 20, passed: 12, spec: { level: 4 } });
  expect(sessionMoment()).toMatchObject({ reached: "11 of 12 crosses without a stop over 0.5 s, in at most 8 turns." });
  // kept over a reload
  reloadCoach();
  coachProgressChanged();
  expect(todaysPlan()!.blocks[0]).toMatchObject({ done: 20, passed: 12 });
}, 120_000);

test("done in another tab: that one leads on, this one keeps still", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, target: 4, need: 3 }, { ...solves, target: 4 }], { session: { startedAt: Date.now() - 1000, on: "x" } });
  const plan = structuredClone(todaysPlan()!);
  Object.assign(plan.blocks[0], { done: 4, passed: 4, lastAt: Date.now() });
  localStorage.setItem(COACH_KEY, JSON.stringify({ v: 1, goal: 12, minutes: 30, plans: [plan] }));
  opened.length = 0;
  readOtherTab();
  await settle();
  expect(todaysPlan()!.blocks[0].done).toBe(4);
  expect(sessionMoment()).toBeNull();
  expect(opened).toEqual([]);
});

test("the drill is over, its solves are begun: the moment asks for what is left of them", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, target: 4, need: 3 }, { ...solves, target: 6, done: 3, passed: 1 }], { session: { startedAt: Date.now() - 2000, on: "x" } });
  for (let i = 0; i < 4; i++) await tryCross(false);
  expect(sessionMoment()!.kind).toBe("question");
  answerQuestion(null);
  expect(sessionMoment()).toMatchObject({ kind: "next", next: { title: "3 more timed solves" } });
});

test("reloaded before the end was seen: it can still be had", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, done: 20, passed: 15 }, { ...solves, startedAt: Date.now() - 900, done: 15, passed: 12 }], { session: { startedAt: Date.now() - 1000 } });
  expect(sessionState(todaysPlan()!)).toBe("done");
  expect(sessionMoment()).toBeNull();
  await startSession();
  expect(sessionMoment()).toMatchObject({ kind: "end" });
  expect(todaysPlan()!.session!.endedAt).toBeGreaterThan(0);
});
