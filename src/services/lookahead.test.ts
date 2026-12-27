import "../testSetup";
import { beforeEach, expect, test } from "bun:test";
import type { TrainerAttempt } from "../types/trainer";
import { lookaheadSettings, saveLookaheadSettings, stepAfterSet, stopsAsking } from "./lookahead";
import { deleteTrainerAttempt, getTrainerAttempts, saveTrainerAttempt } from "./trainerStore";

const DAY = 86_400_000;
let n = 0;
const save = (over: Partial<TrainerAttempt>) => saveTrainerAttempt({ id: `t${n++}`, endedAt: Date.now(), type: "lookahead", face: "U", targetLength: 0, scramble: "R", timeMs: 1000, moves: [], moveCount: 1, optimalLength: 0, overhead: 0, isDNF: false, ...over });
beforeEach(() => {
  localStorage.clear();
  for (const a of getTrainerAttempts()) deleteTrainerAttempt(a.id);
});

test("who has never drilled begins with finding, also after a mere visit", () => {
  expect(lookaheadSettings().step).toBe("find");
  localStorage.setItem("nact_lookahead", JSON.stringify({ pace: null, streak: 0, sound: false, volume: 0.3, light: true, bottom: null }));
  expect(lookaheadSettings()).toMatchObject({ step: "find", sound: false, volume: 0.3, show: true });
  // turned off, it stays off
  saveLookaheadSettings({ ...lookaheadSettings(), show: false });
  expect(lookaheadSettings().show).toBe(false);
});
test("who has turned to the beat before keeps the beat, the pace and the tries", () => {
  localStorage.setItem("nact_lookahead", JSON.stringify({ pace: 135, streak: 1, sound: true, volume: 0.5, light: true, bottom: "D" }));
  expect(lookaheadSettings()).toMatchObject({ step: "beat", pace: 135, streak: 1, bottom: "D", stepSince: 0 });
  // the tries brought in from a backup, the settings not
  localStorage.clear();
  save({ pace: 120, passed: true });
  expect(lookaheadSettings().step).toBe("beat");
  // … and a step chosen by hand goes before that
  saveLookaheadSettings({ ...lookaheadSettings(), step: "two", stepSince: 5 });
  expect(lookaheadSettings()).toMatchObject({ step: "two", stepSince: 5 });
  localStorage.setItem("nact_lookahead", JSON.stringify({ step: "nonsense", pace: 100 }));
  expect(lookaheadSettings().step).toBe("beat");
});
test("after a set: only tries of this step, since it was begun", () => {
  const now = Date.now();
  for (const d of [3, 1]) for (let i = 0; i < 8; i++) save({ endedAt: now - d * DAY + i * 1000, step: "find", passed: i < 6 });
  for (let i = 0; i < 8; i++) save({ endedAt: now - DAY + i * 1000, pace: 120, passed: false });
  expect(stepAfterSet({ step: "find", stepSince: 0 })).toMatchObject({ step: "two", why: "up" });
  expect(stepAfterSet({ step: "find", stepSince: now - 2 * DAY })).toMatchObject({ step: "find", first: true });
  expect(stepAfterSet({ step: "two", stepSince: 0 })).toMatchObject({ step: "two", why: null });
});
test("never shown in two sets: it stops asking; turned on again it asks for two more", () => {
  const now = Date.now();
  for (let i = 0; i < 20; i++) save({ endedAt: now - 2 * DAY + i, step: "find" });
  // from before it was asked for
  expect(stopsAsking({ showSince: 0 })).toBe(false);
  for (let i = 0; i < 16; i++) save({ endedAt: now - DAY + i, step: "find", shown: [] });
  expect(stopsAsking({ showSince: 0 })).toBe(true);
  expect(stopsAsking({ showSince: now - DAY + 5 })).toBe(false);
  // … and what was shown and not had holds the step back
  for (let i = 0; i < 8; i++) save({ endedAt: now + i, step: "find", passed: true, shown: [{ at: 0, slot: "FR", ms: -400 }], hadNext: { had: 1, n: 3 } });
  expect(stepAfterSet({ step: "find", stepSince: now })).toMatchObject({ step: "find", notHad: true });
});
