import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import "../testSetup";
import type { StoredBlock, StoredPlan } from "../logic/coach/types";
import type { TrainerAttempt } from "../types/trainer";
import { COACH_KEY, coachProgressChanged, heardFromOtherTab, reloadCoach, today, todaysBlock, todaysPlan } from "./coachPlan";
import { afterBlock, afterWords, answerVoice, calmNow, end, goOn, justBegun, isHeld, leave, resetSession, sessionMoment, sessionState, skipLesson, startSession } from "./session";
import { saveTrainerAttempt } from "./trainerStore";
import { deleteSolve, saveSolve } from "./solveStore";
import type { SolveRecord } from "../types/solve";
import { setAttemptRunning } from "./attemptState";
import { forgetLesson, lessonFor } from "./lesson";
import { syntheticHistory } from "../testing/syntheticHistory";

const cross: StoredBlock = { id: "x", skill: "cross", part: "cross", title: "20 crosses", why: "", goal: "No stop", target: 20, need: 16, minutes: 11, spec: { type: "cross", level: 5, bottom: "U", maxPauseMs: 500, maxMoves: 8 }, startedAt: null, done: 0, passed: 0 };
const solves: StoredBlock = { ...cross, id: "y", skill: "solves:cross_flow", title: "15 timed solves", why: "The cue of the plan.", target: 15, need: 11, spec: { type: "solves", mark: "cross_flow", maxMs: 300 } };
const store = (blocks: StoredBlock[], x: Partial<StoredPlan> = {}) => {
  localStorage.setItem(COACH_KEY, JSON.stringify({ v: 1, goal: 12, minutes: 30, plans: [{ day: today(), minutes: 30, level: 12, blocks, ...x }] }));
  // first this: a block that is done from the start is no news
  resetSession();
  reloadCoach();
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

test("one start: warm-up first, then the drill, and the solves, without a question in between", async () => {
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
  expect(m).toMatchObject({ kind: "round", block: "y", last: "x", text: "Now 15 timed solves.", think: "The cue of the plan." });
  // of a round too: what counts is news until its first try
  expect(justBegun({ id: "y", done: 0 })).toBe(true);
  expect(justBegun({ id: "y", done: 1 })).toBe(false);
  // a reload here loses nothing but the screen
  reloadCoach();
  resetSession();
  expect(sessionMoment()).toBeNull();
  expect(sessionState(todaysPlan()!)).toBe("open");
  await startSession();
  expect(todaysPlan()!.blocks[2].startedAt).not.toBeNull();
}, 120_000);

test("the voice is asked for once, before anything else, and either answer begins the session", async () => {
  const g = globalThis as unknown as Record<string, unknown>;
  g.speechSynthesis = { getVoices: () => [{ name: "Own", lang: "en-US", localService: true, default: true }], speak() {}, cancel() {} };
  try {
    store([cross, solves]);
    await startSession();
    expect(sessionMoment()).toEqual({ kind: "voice" });
    expect(todaysPlan()!.session).toBeUndefined();
    answerVoice(false);
    await settle();
    expect(sessionMoment()).toBeNull();
    expect(todaysPlan()!.session).toBeDefined();
    expect(localStorage.getItem("nact_voice")).toBe("0");
    end();
    leave();
    await startSession();
    expect(sessionMoment()?.kind).not.toBe("voice");
  } finally {
    delete g.speechSynthesis;
  }
});

test("stopping keeps the plan open for today", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, target: 10, need: 8 }, { ...solves, spec: { type: "solves", mark: "last_layer", maxMs: 300 } }], { session: { startedAt: Date.now() - 1000 } });
  for (let i = 0; i < 10; i++) await tryCross(i % 2 > 0);
  expect(sessionMoment()).toMatchObject({ kind: "next", id: "y", name: "Solves with one task", say: "The cue of the plan.", note: "", goal: "no stop" });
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
  expect(sessionMoment()).toMatchObject({ kind: "round", text: "Now 15 timed solves." });
  // kept over a reload
  reloadCoach();
  coachProgressChanged();
  expect(todaysPlan()!.blocks[0]).toMatchObject({ done: 20, passed: 12 });
}, 120_000);

test("stopped in the middle of the slow solves: the ones after that are solves as always", async () => {
  const slow: StoredBlock = { ...solves, id: "s", skill: "solves:f2l_inside", title: "8 slow solves", target: 8, need: 5, spec: { type: "solves", mark: "f2l_inside", maxMs: 0 } };
  store([{ ...cross, startedAt: 1, done: 20, passed: 15 }, { ...slow, startedAt: Date.now() - 1000, done: 2, passed: 1 }], { session: { startedAt: Date.now() - 2000, on: "s" } });
  await startSession();
  expect(calmNow()).toBe("slow");
  end();
  leave();
  expect(calmNow()).toBeNull();
  await startSession();
  expect(calmNow()).toBe("slow");
});

test("stopped in the middle of the warm-up: the solves after that show their times", async () => {
  store([{ ...warm, startedAt: null, done: 0, passed: 0 }, cross, solves], { session: { startedAt: Date.now() } });
  await startSession();
  expect(calmNow()).toBe("warm");
  leave();
  expect(calmNow()).toBeNull();
  await startSession();
  expect(calmNow()).toBe("warm");
  Object.assign(todaysPlan()!.blocks[0], { done: 3, passed: 3 });
  expect(calmNow()).toBeNull();
});

test("stopped while the opening is looked for: it does not come up over the plan", async () => {
  withSolves();
  forgetLesson();
  store([{ ...warm, startedAt: Date.now() - 1000, done: 0, passed: 0 }, pauses, solves], { session: { startedAt: Date.now() - 1000, on: "w" } });
  // the warm-up's last solve
  const ids = ["new-0", "new-1", "new-2"];
  const some = Object.values(JSON.parse(localStorage.getItem("nact_solves")!) as Record<string, SolveRecord>)[0];
  ids.forEach((id, k) => saveSolve({ ...some, id, endedAt: Date.now() - 3 + k }));
  coachProgressChanged();
  expect(todaysPlan()!.blocks[0].done).toBe(3);
  expect(sessionMoment()).toBeNull();
  leave();
  await new Promise((r) => setTimeout(r, 1500));
  ids.forEach(deleteSolve);
  expect(sessionMoment()).toBeNull();
  forgetLesson();
}, 120_000);

test("done in another tab: that one leads on, this one keeps still", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, target: 4, need: 3 }, { ...solves, target: 4 }], { session: { startedAt: Date.now() - 1000, on: "x" } });
  const plan = structuredClone(todaysPlan()!);
  Object.assign(plan.blocks[0], { done: 4, passed: 4, lastAt: Date.now() });
  localStorage.setItem(COACH_KEY, JSON.stringify({ v: 1, goal: 12, minutes: 30, plans: [plan] }));
  opened.length = 0;
  heardFromOtherTab();
  await settle();
  expect(todaysPlan()!.blocks[0].done).toBe(4);
  expect(sessionMoment()).toBeNull();
  expect(opened).toEqual([]);
});

test("reloaded before the end was seen: it can still be had", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, done: 20, passed: 15 }, { ...solves, startedAt: Date.now() - 900, done: 15, passed: 12 }], { session: { startedAt: Date.now() - 1000 } });
  expect(sessionState(todaysPlan()!)).toBe("done");
  expect(sessionMoment()).toBeNull();
  await startSession();
  expect(sessionMoment()).toMatchObject({ kind: "end" });
  expect(todaysPlan()!.session!.endedAt).toBeGreaterThan(0);
});

test("made easier at the last try of its round: the solves are open, not the crosses again", async () => {
  // four rounds: after 4, 8, 12 and 15 crosses it is the solves' turn
  store([{ ...cross, startedAt: Date.now() - 1000, target: 15, need: 9 }, { ...solves, target: 8, need: 5, done: 2, passed: 1 }], { session: { startedAt: Date.now() - 1000, on: "x" } });
  for (let i = 0; i < 7; i++) await tryCross(i === 3);
  opened.length = 0;
  await tryCross(false);
  expect(todaysPlan()!.blocks[0].changed).toMatchObject({ done: 8, harder: false });
  // missed: its page keeps saying why, and is not opened anew with the new length
  expect(opened).toEqual([]);
  expect(isHeld("x")).toBe(true);
  afterBlock();
  await settle();
  expect(todaysPlan()!.session!.on).toBe("y");
  expect(opened).toEqual([{ type: "act-open-tab", detail: "solve" }]);
}, 120_000);

const pauses: StoredBlock = { ...cross, id: "l", skill: "lookahead", part: "f2l_wait", title: "12 F2Ls", why: "You stop too often.", target: 12, need: 8, spec: { type: "lookahead" } };
const warm: StoredBlock = { ...solves, id: "w", skill: "solves:warm-up", title: "3 solves to warm up", why: "", target: 3, need: 0, spec: { type: "solves", mark: "any", maxMs: 0 }, startedAt: 1, done: 3, passed: 3 };
const withSolves = () => {
  const h = syntheticHistory({ solves: 30, seed: 3, days: 3, endAt: Date.now() - 3_600_000, plants: { pairWaitMs: 450 } });
  localStorage.setItem("nact_solves", JSON.stringify(h.solves));
  localStorage.setItem("nact_sessions", JSON.stringify([h.session]));
};

test("the opening: two solves of one's own with today's subject, skipped with one gesture, and not again for a week", async () => {
  withSolves();
  forgetLesson();
  // the first look may take longer than anybody is kept waiting
  while (!(await lessonFor(pauses, true)).moments.length) await settle();
  store([warm, pauses, solves], { session: { startedAt: Date.now() - 60_000 } });
  await startSession();
  const m = sessionMoment()!;
  expect(m).toMatchObject({ kind: "lesson", why: "You stop too often.", title: "Two of your newest solves show it." });
  if (m.kind !== "lesson") throw new Error();
  expect(m.moments).toHaveLength(2);
  // a reload in the middle of it: it is still to be had
  expect(todaysPlan()!.session!.lesson).toBeUndefined();
  resetSession();
  while (!(await lessonFor(pauses, true)).moments.length) await settle();
  await startSession();
  expect(sessionMoment()?.kind).toBe("lesson");
  skipLesson();
  await settle();
  expect(sessionMoment()).toBeNull();
  expect(todaysPlan()!.blocks[1].startedAt).not.toBeNull();
  expect(todaysPlan()!.session!.lesson).toBe("lookahead");
  // stopped and gone on with: straight to the exercise
  await startSession();
  expect(sessionMoment()).toBeNull();
}, 120_000);

test("the opening gone through: then what comes next, with its goal", async () => {
  withSolves();
  forgetLesson();
  while (!(await lessonFor(pauses, true)).moments.length) await settle();
  store([warm, pauses, solves], { session: { startedAt: Date.now() - 60_000 } });
  await startSession();
  goOn();
  expect(sessionMoment()).toMatchObject({ kind: "next", id: "l", name: "Finding pairs" });
  expect(todaysPlan()!.session!.lesson).toBe("lookahead");
}, 120_000);

test("the last try of a block was missed: its page keeps saying why until the user goes on", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, target: 2, need: 1 }, { ...solves, spec: { type: "solves", mark: "last_layer", maxMs: 300 } }], { session: { startedAt: Date.now() - 1000, on: "x" } });
  await tryCross(true);
  await tryCross(false);
  expect(todaysPlan()!.blocks[0].done).toBe(2);
  expect(sessionMoment()).toBeNull();
  expect(afterWords()).toBe("Go on");
  // another try there changes nothing
  await tryCross(true);
  expect(sessionMoment()).toBeNull();
  afterBlock();
  expect(sessionMoment()).toMatchObject({ kind: "next", id: "y" });
  expect(afterWords()).toBe("Back to the plan");
});

test("the last try of a round was missed: the solves wait for the user; a pass goes on by itself", async () => {
  // (from now: the crosses of the round before are not its own)
  const round = () => store([{ ...cross, startedAt: Date.now(), target: 8, need: 5 }, { ...solves, target: 4, need: 2 }], { session: { startedAt: Date.now(), on: "x" } });
  round();
  for (let i = 0; i < 3; i++) await tryCross(true);
  await tryCross(false);
  expect(todaysPlan()!.blocks[0].done).toBe(4);
  expect(sessionMoment()).toBeNull();
  expect(isHeld("x")).toBe(true);
  expect(afterWords()).toBe("Go on");
  expect(todaysPlan()!.session!.on).toBe("x");
  afterBlock();
  await settle();
  expect(isHeld("x")).toBe(false);
  expect(sessionMoment()).toMatchObject({ kind: "round", text: "Now 2 timed solves." });
  leave();
  // tried again there instead: missed again it stays, passed it goes on
  round();
  for (let i = 0; i < 5; i++) await tryCross(i < 3);
  expect(isHeld("x")).toBe(true);
  await tryCross(true);
  expect(isHeld("x")).toBe(false);
  expect(sessionMoment()).toMatchObject({ kind: "round", text: "Now 2 timed solves." });
  leave();
  round();
  for (let i = 0; i < 4; i++) await tryCross(i > 0);
  expect(sessionMoment()).toMatchObject({ kind: "round", text: "Now 2 timed solves." });
}, 120_000);

test("practised right after the miss already: nothing left to read", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, target: 1, need: 1 }, { ...solves, spec: { type: "solves", mark: "last_layer", maxMs: 300 } }], { session: { startedAt: Date.now() - 1000, on: "x" } });
  await new Promise((r) => setTimeout(r, 3));
  saveTrainerAttempt({ id: "gone-through", endedAt: Date.now(), type: "cross", face: "U", targetLength: 5, timeMs: 1500, moveCount: 6, moves: [], longestPauseMs: 900, isDNF: false } as unknown as TrainerAttempt);
  coachProgressChanged(true);
  expect(sessionMoment()).toMatchObject({ kind: "next", id: "y" });
});

test("solves after Stop are the user's own, those after going on count again", async () => {
  withSolves();
  const some = Object.values(JSON.parse(localStorage.getItem("nact_solves")!) as Record<string, SolveRecord>)[0];
  const ids: string[] = [];
  const solve = async () => {
    await new Promise((r) => setTimeout(r, 4));
    ids.push(`own-${ids.length}`);
    saveSolve({ ...some, id: ids.at(-1)!, endedAt: Date.now() });
    await new Promise((r) => setTimeout(r, 4));
    coachProgressChanged();
  };
  store([{ ...solves, skill: "solves", title: "5 normal solves", target: 5, need: 5, spec: { type: "solves", mark: "any", maxMs: 0 } }]);
  try {
    await startSession();
    await solve();
    expect(todaysPlan()!.blocks[0].done).toBe(1);
    leave();
    await solve();
    await solve();
    expect(todaysPlan()!.blocks[0].done).toBe(1);
    // kept over a reload
    reloadCoach();
    coachProgressChanged();
    expect(todaysPlan()!.blocks[0].done).toBe(1);
    await startSession();
    await solve();
    expect(todaysPlan()!.blocks[0].done).toBe(2);
  } finally {
    ids.forEach(deleteSolve);
  }
});

test("stopped at the opening of a session: nothing to sum up", async () => {
  withSolves();
  store([{ ...pauses }, solves], { session: { startedAt: Date.now() } });
  await startSession();
  end();
  expect(sessionMoment()).toBeNull();
  expect(todaysPlan()!.session!.endedAt).toBeUndefined();
}, 120_000);

test("no solve is looked at while a clock runs", async () => {
  withSolves();
  forgetLesson();
  const clock = {};
  setAttemptRunning(clock, true);
  const waiting = Promise.resolve(lessonFor(pauses, false));
  let there = false;
  void waiting.then(() => (there = true));
  await new Promise((r) => setTimeout(r, 1200));
  expect(there).toBe(false);
  setAttemptRunning(clock, false);
  while (!(await lessonFor(pauses, false)).moments.length) await settle();
  forgetLesson();
}, 120_000);

test("a block finished in another tab is that tab's to go on from", async () => {
  store([{ ...cross, startedAt: Date.now() - 1000, done: 19, passed: 19 }, { ...solves, spec: { type: "solves", mark: "time", maxMs: 12_000 } }], { session: { startedAt: Date.now() - 1000, on: "x" } });
  // what the other tab stored, and how this one hears of it
  const text = JSON.parse(localStorage.getItem(COACH_KEY)!);
  Object.assign(text.plans[0].blocks[0], { done: 20, passed: 20, lastAt: Date.now() });
  localStorage.setItem(COACH_KEY, JSON.stringify(text));
  heardFromOtherTab();
  await settle();
  expect(todaysBlock("x")!.done).toBe(20);
  expect(sessionMoment()).toBeNull();
  expect(opened).toEqual([]);
  expect(todaysPlan()!.blocks[1].startedAt).toBeNull();
});
