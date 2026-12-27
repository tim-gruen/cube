import { beforeEach, expect, test } from "bun:test";
import "../testSetup";
import { FRAMES, solvedState } from "@wodzik/cubecore/core";
import { computeFacts } from "../logic/insights/facts";
import { mainRows, rowOf } from "../logic/coach/rows";
import { syntheticHistory } from "../testing/syntheticHistory";
import { frameForBottom } from "../logic/trainerCatalog";
import { coachProgressChanged, ensurePlan, reloadCoach, setMinutes, startPractice, todaysPlan } from "./coachPlan";
import { f2lSchedule, saveCaseTry } from "./f2lCases";
import { getTrainerAttempts } from "./trainerStore";

const frame = frameForBottom("U");
const way = { caseId: "F2L 25", written: "R U R'", tokens: ["R", "U", "R'"] };
const item = { caseId: "F2L 25", slot: "BR" as const };
const tried = (how: "right" | "lost", shown = false) => ({ how, shown, turns: 3, from: solvedState(), moves: [{ move: "R", t: 5 }, { move: "U", t: 205 }] });

beforeEach(() => {
  localStorage.clear();
  reloadCoach();
});

test("a try is saved as an attempt like any other, and says when the case is next", () => {
  saveCaseTry(item, frame, way, tried("lost"), false);
  const a = getTrainerAttempts().at(-1)!;
  expect(a).toMatchObject({ type: "f2l-case", caseName: "F2L 25", slots: ["BR"], passed: false, hintUsed: true, timeMs: 200, optimalLength: 3 });
  expect(FRAMES[a.frameId!]).toBe(frame);
  expect(f2lSchedule().coming).toMatchObject([{ caseId: "F2L 25", inDays: 1 }]);
  expect(f2lSchedule(Date.now() + 86_400_000).due).toHaveLength(1);
});

test("due cases get their minutes behind the day's drill and its solves, not in the short plan", () => {
  saveCaseTry(item, frame, way, tried("lost"), false);
  const day = Date.now;
  Date.now = () => day() + 86_400_000;
  try {
    const h = syntheticHistory({ solves: 60, seed: 3, days: 6, endAt: Date.now() - 3_600_000 });
    const rows = mainRows(h.solves.map((s) => rowOf(computeFacts(s, undefined, h.spans.get(s.id) ?? null)!, s)!));
    const long = ensurePlan(rows, 15_000);
    expect(long.blocks[2]).toMatchObject({ skill: "f2l-cases", target: 8, spec: { type: "f2l-cases" } });
    expect(new Set(long.blocks.map((b) => b.id)).size).toBe(long.blocks.length);
    setMinutes(15);
    expect(ensurePlan(rows, 15_000).blocks.map((b) => b.skill)).not.toContain("f2l-cases");
  } finally {
    Date.now = day;
  }
});

test("its block counts what was asked, not the lesson after it", async () => {
  (globalThis as { window?: unknown }).window = Object.assign(new EventTarget(), { location: { hash: "" }, scrollTo: () => {} });
  try {
    await startPractice({ id: "case-long", kind: "f2l" });
    saveCaseTry(item, frame, way, tried("right"), false);
    saveCaseTry(item, frame, way, tried("right", true), true);
    saveCaseTry({ ...item, caseId: "F2L 1" }, frame, way, tried("lost"), false);
    coachProgressChanged();
    expect(todaysPlan()!.blocks[0]).toMatchObject({ skill: "f2l-cases", done: 2, passed: 1 });
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});
