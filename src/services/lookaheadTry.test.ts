import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import "../testSetup";
import type { StoredBlock } from "../logic/coach/types";
import type { TrainerAttempt } from "../types/trainer";
import { COACH_KEY, onCoachPlanChange, reloadCoach, today, todaysBlock } from "./coachPlan";
import { type LookaheadSettings, lookaheadSettings, saveLookaheadSettings } from "./lookahead";
import { keepTry } from "./lookaheadTry";
import { leave, resetSession, sessionMoment } from "./session";
import { deleteTrainerAttempt, getTrainerAttempts, saveTrainerAttempt } from "./trainerStore";

const DAY = 86_400_000;
const drill: StoredBlock = { id: "l", skill: "lookahead", part: "f2l_wait", title: "8 F2Ls", why: "", goal: "", target: 8, need: 6, minutes: 6, spec: { type: "lookahead", step: "find" }, startedAt: Date.now() - 60_000, done: 0, passed: 0 };
const solves: StoredBlock = { ...drill, id: "s", skill: "solves:f2l_flow", title: "8 timed solves", spec: { type: "solves", mark: "f2l_flow", maxMs: 300 }, startedAt: null };
const start = (blocks: StoredBlock[]) => {
  localStorage.setItem(COACH_KEY, JSON.stringify({ v: 1, goal: 12, minutes: 30, plans: [{ day: today(), minutes: 30, level: 12, blocks, session: { startedAt: Date.now() - 60_000, on: "l" } }] }));
  resetSession();
  reloadCoach();
};
const aTry = (endedAt: number, x: Partial<TrainerAttempt> = {}): TrainerAttempt => ({ id: crypto.randomUUID(), endedAt, type: "lookahead", face: "U", targetLength: 0, timeMs: 20_000, moveCount: 30, moves: [], step: "find", passed: true, isDNF: false, ...x }) as unknown as TrainerAttempt;
const yesterday = () => [...Array(8)].forEach((_, i) => saveTrainerAttempt(aTry(Date.now() - DAY + i)));
/** As the page does it: the settings it holds go from try to try. */
function play(n: number, { block = "l" as string | null, x = {} as Partial<TrainerAttempt> } = {}) {
  let settings = lookaheadSettings();
  let move = null;
  for (let i = 1; i <= n; i++) ({ settings, move } = keepTry(aTry(Date.now(), x), settings, { block: block ? todaysBlock(block) : null, full: i === 8, showing: false }));
  return { settings, move };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

beforeEach(() => {
  (globalThis as { window?: unknown }).window = Object.assign(new EventTarget(), { location: { hash: "" }, scrollTo: () => {} });
  localStorage.clear();
  for (const a of getTrainerAttempts()) deleteTrainerAttempt(a.id);
  saveLookaheadSettings({ ...lookaheadSettings(), step: "find", stepSince: 0 });
});
afterEach(() => leave());
afterAll(() => void delete (globalThis as { window?: unknown }).window);

test("in a session the step up is kept before the session hears of the last try", async () => {
  for (const blocks of [[drill, solves], [solves, drill], [drill]]) {
    localStorage.clear();
    for (const a of getTrainerAttempts()) deleteTrainerAttempt(a.id);
    saveLookaheadSettings({ ...lookaheadSettings(), step: "find", stepSince: 0 });
    yesterday();
    start(blocks);
    play(7);
    expect(lookaheadSettings().step).toBe("find");
    // whoever is told that the block is done: the session opens the next page there, or makes tomorrow's plan
    const seen: string[] = [];
    const off = onCoachPlanChange(() => void seen.push(lookaheadSettings().step));
    const { move } = keepTry(aTry(Date.now()), lookaheadSettings(), { block: todaysBlock("l"), full: false, showing: false });
    off();
    await settle();
    expect(todaysBlock("l")!.done).toBe(8);
    expect(move).toMatchObject({ step: "two", why: "up" });
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(["two"]));
    if (blocks.length === 1) expect(sessionMoment()?.kind).toBe("end");
    leave();
  }
});

test("the first good day keeps the step, and so does a set that is not over", () => {
  start([drill, solves]);
  expect(play(8).move).toMatchObject({ step: "find", why: null, first: true });
  expect(lookaheadSettings().step).toBe("find");
});

test("a block of another step says nothing about this one", () => {
  yesterday();
  start([drill, solves]);
  saveLookaheadSettings({ ...lookaheadSettings(), step: "beat" } as LookaheadSettings);
  expect(play(8).move).toBeNull();
  expect(lookaheadSettings().step).toBe("beat");
});

test("without the coach the set is what counts, and the beat is kept with every try", () => {
  yesterday();
  expect(play(8, { block: null }).move).toMatchObject({ step: "two", why: "up" });
  saveLookaheadSettings({ ...lookaheadSettings(), step: "beat", pace: 100, streak: 1 });
  play(1, { block: null, x: { step: undefined, pace: 100 } });
  expect(lookaheadSettings()).toMatchObject({ streak: 0 });
  expect(lookaheadSettings().pace).toBeGreaterThan(100);
});
