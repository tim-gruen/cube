import { describe, expect, it } from "bun:test";
import { howTo } from "../practice/howTo";
import type { FocusResult, FocusSet } from "./focusSet";
import { nextWords, progressWords, solveWords, summaryWords } from "./words";

const r = (pass: boolean | null, value: number | null = 700, timeMs = 14000): FocusResult => ({ solveId: `${Math.random()}`, timeMs, pass, value });
const set = (results: FocusResult[], x: Partial<FocusSet> = {}): FocusSet => ({ v: 1, id: "a", goal: "f2l_flow", title: "", cue: "Find the next pair.", rules: [{ measure: "f2l_gap", max: 900 }], size: 8, target: 500, startedAt: 0, endedAt: null, results, usualMs: 14400, source: "solve", ...x });

describe("focus set words", () => {
  it("after a solve", () => {
    const s = set([]);
    expect(solveWords(s, r(true), null)).toEqual({ what: "Passed. Longest wait before a pair 0.7 s.", next: null });
    expect(solveWords(s, r(false, 1400))).toEqual({ what: "Missed. Longest wait before a pair 1.4 s, the mark is 0.9 s.", next: "Find the next pair." });
    expect(solveWords(s, r(false, 940), null)).toEqual({ what: "Missed. Longest wait before a pair 0.94 s, the mark is 0.9 s.", next: "Find the next pair." });
    expect(solveWords(s, { ...r(false), missedGuard: { measure: "f2l_time", value: 9100, max: 8300 } }, null).what).toBe("Missed: the goal was met, but F2L took 9.1 s. The limit is 8.3 s.");
    expect(solveWords(s, { ...r(false), missedGuard: { measure: "f2l_time", value: 8004, max: 8000 } }, null).what).toContain("F2L took 8.01 s. The limit is 8.0 s.");
    expect(solveWords(s, r(null, null), null).what).toBe("This one does not count for the set.");
  });
  it("a stop inside a pair: which one, and what answers it, never the next corner", () => {
    const s = set([], { cue: "While a pair goes in, look for the next corner.", rules: [{ measure: "f2l_inside", max: 0 }] });
    const stop = { ms: 800, pair: 3, slot: "FR" as const, colours: "green-red", why: "start" as const, next: "You had only just started it: decide its whole way before the first turn." };
    expect(solveWords(s, r(false, 800), null, stop)).toEqual({ what: "Missed. You stopped 0.8\u00a0s in the third pair, green-red.", next: stop.next });
    expect(solveWords(s, r(false, 800))).toEqual({ what: "Missed. You stopped 0.8 s inside a pair.", next: "Go through it to its end before its first turn." });
  });
  it("the longest stop in F2L: where it was, and what answers it there", () => {
    const s = set([], { cue: "Look for the next corner.", rules: [{ measure: "f2l_stop", max: 900 }] });
    expect(solveWords(s, r(true, 800)).what).toBe("Passed. Longest stop in F2L 0.8 s.");
    expect(solveWords(s, r(false, 1100), null, null, { pair: 2, inside: true })).toEqual({ what: "Missed. You stopped 1.1 s in the second pair. The mark is 0.9 s.", next: "Go through it to its end before its first turn." });
    const before = solveWords(s, r(false, 1100), null, null, { pair: 3, inside: false });
    expect(before.what).toBe("Missed. You waited 1.1 s before the third pair. The mark is 0.9 s.");
    expect(before.next).toBe(howTo({ id: "f2l-pauses" }).cue);
    expect(solveWords(s, r(false, 1100), null, null, { pair: 1, inside: false }).next).toBe(howTo({ id: "first-pair" }).cue);
  });
  it("on the way and at the end", () => {
    expect(progressWords(set([]))).toBe("8 solves to go");
    expect(progressWords(set([r(true), r(false), r(null)]))).toBe("1 of 2 passed, 6 to go");
    const done = set([...Array(6).fill(0).map(() => r(true)), r(false), r(false)], { endedAt: 1 });
    expect(summaryWords(done)).toBe("6 of 8 passed. Average 14.00, usually 14.40.");
    expect(summaryWords(done, true)).toBe("6 of 8 passed. They were slow on purpose and stay out of your averages.");
    expect(nextWords(done)).toBe("Next set: no wait over 0.7 s before a pair.");
    expect(nextWords({ ...done, results: done.results.map((x, i) => ({ ...x, pass: i < 4 })) })).toBe("Next set the same: no wait over 0.9 s before a pair, until three in four pass.");
    // a block of the plan: the coach sets the next mark
    const block = { id: "b", spec: { type: "solves" as const, mark: "f2l_flow" as const, maxMs: 600 }, need: 6 };
    expect([summaryWords({ ...done, block }), nextWords({ ...done, block })]).toEqual(["Passed: 6 of 8. Average 14.00, usually 14.40.", ""]);
    expect(nextWords({ ...done, block: { ...block, need: 7 } })).toBe("The plan asked for 7. The coach sets the next mark from this.");
    expect(nextWords({ ...done, target: 900 })).toContain("at the target");
  });
});
