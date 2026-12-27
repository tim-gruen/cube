import { describe, expect, test } from "bun:test";
import { type State, encodeState, frameFor, reframe, solvedState } from "@wodzik/cubecore/core";
import { seededRandom } from "@wodzik/cubecore/solve";
import type { TrainerAttempt } from "../../types/trainer";
import { readCross } from "../crossCoach/crossModel";
import { howTo } from "../practice/howTo";
import { habits, nothingFound } from "./habits";
import { DEFAULT_PASS_MARK } from "./passMark";
import { shortScramble } from "./shortScramble";

test("nothing found is no all-clear before about 60 tries, and says how many more it takes", () => {
  expect(nothingFound(4)).toBe("Too early to say. Do 6 more.");
  expect(nothingFound(10)).toContain("about 50 more");
  expect(nothingFound(33)).toContain("about 30 more");
  expect(nothingFound(59)).toContain("about 10 more");
  for (const n of [60, 200]) expect(nothingFound(n)).toBe("Nothing stands out in your last 60 tries. A clear weakness would most likely have shown by now.");
});

const D = frameFor("D");
/** Tries as they come: a cross, extra moves and a longest stop drawn from `make`. */
function tries(n: number, random: () => number, make: (s: State, i: number) => { overhead: number; pauseMs: number; at?: number; planMs?: number; passed?: boolean }): TrainerAttempt[] {
  return Array.from({ length: n }, (_, i) => {
    const length = 4 + Math.floor(random() * 3);
    const { state } = shortScramble(solvedState(), D, length, { random });
    const x = make(state, i);
    const count = length + x.overhead;
    const at = x.at ?? 1 + Math.floor(random() * (count - 1));
    let t = 0;
    const moves = Array.from({ length: count }, (_, k) => ({ move: k % 2 ? "R" : "F", timestamp: (t += k === at ? x.pauseMs : 100), relativeMs: 0, phase: "active" as const }));
    const passed = x.passed ?? (x.overhead <= 1 && x.pauseMs <= 500);
    return {
      id: String(i), endedAt: i, type: "cross", face: "D", targetLength: length, scramble: "", timeMs: 1000, moves, moveCount: count, optimalLength: length, overhead: x.overhead,
      longestPauseMs: x.pauseMs, planMs: x.planMs ?? 5000 + random() * 20000, trainMode: "plan", passed, caseState: encodeState(state)!, frameId: D.id, isDNF: false,
    } as TrainerAttempt;
  });
}
/** Mostly none, now and then many; mostly flowing, now and then a long stop. */
const usual = (random: () => number) => ({ overhead: Math.max(0, Math.floor(-Math.log(1 - random()) * 1.4)), pauseMs: 250 - Math.log(1 - random()) * 350 });
const flippedBelow = (s: State) => readCross(reframe(s, D))!.some((v) => v >> 1 >= 4 && v >> 1 <= 7 && v % 2);

describe("what stands out", () => {
  test("silent on tries without a pattern", () => {
    const random = seededRandom(7);
    let spoke = 0;
    const looks = 400;
    for (let i = 0; i < looks; i++) if (habits(tries(10 + 10 * (i % 6), random, () => usual(random)), DEFAULT_PASS_MARK).length) spoke++;
    expect(spoke / looks).toBeLessThan(0.04);
  }, 60_000);
  test("silent with too few, and repeats or looked-up ones do not count", () => {
    const random = seededRandom(1);
    const bad = (s: State) => ({ overhead: flippedBelow(s) ? 4 : 0, pauseMs: 200 });
    expect(habits(tries(9, random, bad), DEFAULT_PASS_MARK)).toEqual([]);
    expect(habits(tries(40, random, bad).map((a) => ({ ...a, retry: true })), DEFAULT_PASS_MARK)).toEqual([]);
    expect(habits(tries(40, random, bad).map((a) => ({ ...a, hintUsed: true })), DEFAULT_PASS_MARK)).toEqual([]);
  });
  test("finds the situation that costs moves, with its numbers", () => {
    const random = seededRandom(2);
    const [first, ...rest] = habits(tries(40, random, (s) => { const u = usual(random); return { ...u, overhead: Math.min(u.overhead, 2) + (flippedBelow(s) ? 3 : 0) }; }), DEFAULT_PASS_MARK);
    expect(first.id).toBe("flipped-bottom");
    expect(first.text).toMatch(/^Crosses with an edge in the bottom layer the wrong way round cost you \d\.\d extra moves, the others \d\.\d\.$/);
    expect(first.how).toEqual({ id: "cross-flipped-bottom" });
    expect(howTo(first.how).how.length).toBeGreaterThan(0);
    expect(rest.length).toBeLessThanOrEqual(1);
  });
  test("nothing about stops and moves where only the answer is judged: the cross may be slow there", () => {
    const list = tries(20, seededRandom(3), () => ({ overhead: 1, pauseMs: 900, at: 4 }));
    expect(habits(list, DEFAULT_PASS_MARK).map((x) => x.id)).toContain("stops-late");
    expect(habits(list.map((a) => ({ ...a, type: "cross-corner" as const, follow: { slot: "FR", asked: "corner" as const, right: true } })), DEFAULT_PASS_MARK)).toEqual([]);
  });
  test("finds where the stops come", () => {
    const random = seededRandom(3);
    const late = habits(tries(20, random, () => ({ overhead: 1, pauseMs: 900, at: 4 })), DEFAULT_PASS_MARK);
    expect(late.map((h) => h.id)).toContain("stops-late");
    const early = habits(tries(20, random, () => ({ overhead: 1, pauseMs: 900, at: 1 })), DEFAULT_PASS_MARK);
    expect(early.map((h) => h.id)).toContain("stops-early");
  });
  test("finds that planning longer pays", () => {
    const random = seededRandom(4);
    const h = habits(tries(24, random, (_, i) => ({ overhead: 0, pauseMs: 200, planMs: i % 2 ? 20000 : 6000, passed: i % 2 ? random() < 0.95 : random() < 0.15 })), DEFAULT_PASS_MARK);
    expect(h.map((x) => x.id)).toEqual(["plan-longer"]);
  });
});
