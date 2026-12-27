/** The way from one corner to two pairs, with made-up learners on it: up when it is easy, down when it is too hard, and nobody to and fro. */

import { describe, expect, test } from "bun:test";
import { seededRandom } from "@wodzik/cubecore/solve";
import type { TrainerType } from "../../types/trainer";
import { trainerById } from "../trainerCatalog";
import { CLIMB, arrive, climbTo, exerciseBeside } from "./climb";
import { type Step, WINDOW, changeText, stepChange, stepIndex, stepsFor } from "./progression";
import { DEFAULT_SETTINGS, type TrainerSettings, autoState, difficultyOf, planLimit, readSettings, trainModeOf } from "./settings";

const levels = { min: 1, max: 8 };
const steps = (t: TrainerType) => stepsFor(t, levels, "plan");

/** `chance` of a pass at a step; what was practised after each of `tries`. */
function learn(chance: (type: TrainerType, step: Step, i: number) => number, tries: number, seed: number, from: TrainerSettings = DEFAULT_SETTINGS, type: TrainerType = "cross-corner") {
  const random = seededRandom(seed);
  let s = { ...from, type };
  let results: boolean[] = [];
  const path: { type: TrainerType; step: Step }[] = [];
  for (let i = 0; i < tries; i++) {
    const now = autoState(trainerById(s.type)!, s)!;
    const step = now.steps[now.index];
    path.push({ type: s.type, step });
    results = [...results, random() < chance(s.type, step, i)].slice(-WINDOW);
    const change = stepChange(results);
    const to = climbTo(s.type, now.steps, now.index, change);
    if (to) {
      s = { ...s, type: to, autoSteps: { ...s.autoSteps, [s.type]: { ...now.at, since: i }, [to]: arrive(autoState(trainerById(to)!, s)!.at, i) } };
      results = [];
    } else if (change && now.steps[now.index + change]) {
      s = { ...s, autoSteps: { ...s.autoSteps, [s.type]: { ...now.steps[now.index + change], since: i } } };
      results = [];
    }
  }
  return { path, s };
}

describe("the steps", () => {
  test("up from the last length, down from the first, otherwise within", () => {
    const corner = steps("cross-corner");
    expect(climbTo("cross-corner", corner, corner.length - 1, 1)).toBe("cross-edge");
    expect(climbTo("cross-corner", corner, 0, 1)).toBeNull();
    expect(climbTo("cross-corner", corner, 0, -1)).toBeNull();
    expect(climbTo("cross-edge", steps("cross-edge"), 0, -1)).toBe("cross-corner");
    expect(climbTo("cross-pair", steps("cross-pair"), 0, -1)).toBe("cross-edge");
    expect(climbTo("cross-pair", steps("cross-pair"), steps("cross-pair").length - 1, 1)).toBe("cross-pairs");
    expect(climbTo("cross-pairs", steps("cross-pairs"), steps("cross-pairs").length - 1, 1)).toBeNull();
    expect(climbTo("cross", steps("cross"), steps("cross").length - 1, 1)).toBeNull();
  });
  test("the exercise past the last length and below the first has a name, so none of them is called the last one", () => {
    const edge = steps("cross-edge");
    expect(exerciseBeside("cross-edge", edge, edge.length - 1, 1)).toBe("cross + first pair");
    expect(exerciseBeside("cross-edge", edge, 0, -1)).toBe("cross + one corner");
    expect(exerciseBeside("cross-edge", edge, 0, 1)).toBeNull();
    expect(exerciseBeside("cross", steps("cross"), 0, -1)).toBeNull();
  });
  test("arriving keeps what was reached there and counts afresh", () => {
    expect(arrive({ length: 5, limit: 0, since: 3 }, 90)).toEqual({ length: 5, limit: 0, since: 90 });
  });
  test("what is said on the way", () => {
    const seven = [true, true, true, true, false, true, true, true];
    expect(changeText({ length: 4, limit: 0 }, { length: 5, limit: 0 }, seven)).toBe("7 of 8. Now with one more move.");
    expect(changeText({ length: 3, limit: 0 }, { length: 5, limit: 0 }, seven)).toBe("7 of 8. Now with 2 more moves.");
    expect(changeText({ length: 6, limit: 0 }, { length: null, limit: 0 }, seven)).toBe("7 of 8. Now mixed, like real solves.");
    expect(changeText({ length: null, limit: 0 }, { length: null, limit: 30 }, seven)).toBe("7 of 8. Now with 30 s to plan.");
    expect(changeText({ length: 5, limit: 0 }, { length: 4, limit: 0 }, [false])).toBe("0 of 1. Now with one move less.");
    expect(changeText({ length: null, limit: 15 }, { length: null, limit: 0 }, [false])).toBe("0 of 1. Now without a time limit.");
    expect(changeText({ length: null, limit: 0 }, { length: 6, limit: 0 }, [false])).toBe("0 of 1. Back to crosses of 6 moves.");
  });
});

describe("learners", () => {
  test("somebody who can do it all is at real solves with two pairs after some 100 tries", () => {
    const { path } = learn(() => 1, 160, 1);
    const at = path.findIndex((p) => p.type === "cross-pairs" && p.step.length === null);
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(130);
    // In order, none left out.
    expect([...new Set(path.map((p) => p.type))]).toEqual([...CLIMB]);
  });
  test("who can follow a corner but not a pair ends up at the corner and its edge, not at the pair", () => {
    let there = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { path } = learn((t) => (t === "cross-corner" ? 0.9 : t === "cross-edge" ? 0.65 : 0.15), 300, seed);
      there += path.slice(100).filter((p) => p.type === "cross-edge" || p.type === "cross-corner").length / 200;
    }
    expect(there / 20).toBeGreaterThan(0.6);
  });
  test("at the edge of what one can do it changes less than once in ten tries", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { path } = learn(() => 0.6, 300, seed, DEFAULT_SETTINGS, "cross-edge");
      const changes = path.filter((p, i) => i && (p.type !== path[i - 1].type || p.step.length !== path[i - 1].step.length)).length;
      expect(changes).toBeLessThan(30);
    }
  });
  test("a first pair at 9 of 10 is at crosses of 6 moves within a week of 15 a day", () => {
    const { path } = learn((t) => (t === "cross-pair" ? 0.9 : 0.1), 105, 4, DEFAULT_SETTINGS, "cross-pair");
    expect(path[0].step.length).toBe(4);
    expect(path.findIndex((p) => (p.step.length ?? 9) >= 6)).toBeLessThan(45);
  });
});

describe("the settings", () => {
  test("following is always planned, without a clock, and climbs unless switched off", () => {
    const def = trainerById("cross-corner")!;
    const s = readSettings({ trainMode: "free", planSeconds: 8, difficulty: { "cross-corner": "fixed" } }, false);
    expect([trainModeOf(def, s), planLimit(def, s), s.climbs, s.repeat]).toEqual(["plan", 0, true, true]);
    expect(difficultyOf(def, readSettings(null, false))).toBe("auto");
    expect(readSettings({ climbs: false, repeat: false, difficulty: {} }, false)).toMatchObject({ climbs: false, repeat: false });
  });
  test("a step saved before the lengths changed leads to the one nearest above", () => {
    const pair = steps("cross-pair");
    const at = (length: number | null, limit = 0) => pair[stepIndex(pair, { length, limit })];
    expect(at(2)).toEqual({ length: 3, limit: 0 });
    expect(at(5)).toEqual({ length: 5, limit: 0 });
    expect(at(7)).toEqual({ length: null, limit: 0 });
    expect(at(null, 15)).toEqual({ length: null, limit: 15 });
    expect(at(null, 8)).toEqual({ length: null, limit: 15 });
  });
});
