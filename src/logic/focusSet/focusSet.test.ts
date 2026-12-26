import { describe, expect, it } from "bun:test";
import type { SolveFacts, UnitFacts } from "../insights/types";
import { addSolve, createSet, judge, judged, parseSet, rankGoals, removeSolve, startMark, summarise } from "./focusSet";
import { GOALS, goalById, MEASURES } from "./goals";

const unit = (id: string, gapMs: number, x: Partial<UnitFacts> = {}): UnitFacts => ({
  id,
  group: id.startsWith("f2l") ? "f2l" : id,
  reached: true,
  startMove: 0,
  endMove: 0,
  rawMoves: 8,
  moves: 8,
  totalMs: 1500 + gapMs,
  gapMs,
  lookMs: Math.max(0, gapMs - 300),
  pauseMs: 0,
  turnMs: 1500,
  mistakeMs: 0,
  aufMs: 0,
  ...x,
});
/** A solve with these gaps before its pairs. */
const solve = (n: number, gaps: number[], over: Partial<SolveFacts> = {}): SolveFacts =>
  ({
    v: 5,
    id: `s${n}`,
    endedAt: n,
    timeMs: 14000,
    population: "p",
    isDNF: false,
    units: [unit("cross", 300), ...gaps.map((g, i) => unit(`f2l-${i + 1}`, g)), unit("oll", 600), unit("pll", 700)],
    budget: { turningMs: 0, mistakesMs: 0, idle: {} },
    mistakes: [],
    ...over,
  }) as unknown as SolveFacts;
const flow = goalById("f2l_flow")!;
const recent = Array.from({ length: 12 }, (_, i) => solve(i, [500, 600 + i * 50, 500, 500]));
const newSet = (x = {}) => createSet({ id: "a", goal: flow, level: 12, recent, startedAt: 1, usualMs: 14500, ...x });

describe("marks", () => {
  it("starts where two in three recent solves already are", () => {
    // longest waits 600 … 1150: the 66 % point is 963
    expect(startMark(flow, 12, recent)).toBe(1000);
  });
  it("never starts under the level's target", () => expect(startMark(flow, 12, recent.map((f, i) => solve(i, [300, 300, 300, 300])))).toBe(500));
  it("without a history it starts at half as much again as the target", () => expect(startMark(flow, 12, [])).toBe(800));
  it("the guard is what most recent solves reach", () => {
    const s = newSet();
    expect(s.rules.map((r) => r.measure)).toEqual(["f2l_gap", "f2l_time"]);
    expect(judge(s.rules, recent[5]).pass).toBe(true);
  });
});

describe("judging", () => {
  const s = newSet();
  it("a long wait misses, a short one passes", () => {
    expect(judge(s.rules, solve(1, [500, 1000, 400, 400])).pass).toBe(true);
    expect(judge(s.rules, solve(1, [500, 1010, 400, 400]))).toEqual({ pass: false, value: 1010 });
  });
  it("turning slowly to hide the waits does not pass", () => {
    const slow = solve(1, [300, 300, 300, 300]);
    slow.units = slow.units.map((u) => (u.group === "f2l" ? { ...u, totalMs: u.totalMs + 900, turnMs: u.turnMs + 900 } : u));
    expect(judge(s.rules, slow)).toMatchObject({ pass: false, missedGuard: { measure: "f2l_time" } });
  });
  it("a skip cannot be judged", () => {
    const ll = createSet({ id: "b", goal: goalById("last_layer")!, level: 12, recent, startedAt: 1 });
    const f = solve(1, [300, 300, 300, 300]);
    f.units = f.units.map((u) => (u.group === "oll" || u.group === "pll" ? { ...u, startMove: null, case: { kind: u.id, name: "skip", done: null } } : u));
    expect(judge(ll.rules, f)).toEqual({ pass: null, value: null });
  });
});

describe("the set", () => {
  const good = (n: number) => solve(n, [400, 400, 400, 400]);
  const bad = (n: number) => solve(n, [400, 2000, 400, 400]);
  const run = (fs: SolveFacts[], size = 4) => fs.reduce((s, f) => addSolve(s, f, 99), newSet({ size }));

  it("ends after its size and takes no more", () => {
    const s = run([good(1), bad(2), good(3), good(4), good(5)]);
    expect(s.endedAt).toBe(99);
    expect(s.results.map((r) => r.pass)).toEqual([true, false, true, true]);
  });
  it("counts a solve once, and one that cannot be judged not at all", () => {
    const none = solve(7, []);
    const s = run([good(1), good(1), none, good(2)]);
    expect(s.results).toHaveLength(3);
    expect(judged(s)).toHaveLength(2);
    expect(s.endedAt).toBeNull();
  });
  it("a deleted solve opens it again", () => {
    const s = run([good(1), good(2), good(3), good(4)]);
    expect(removeSolve(s, "s2")).toMatchObject({ endedAt: null });
    expect(removeSolve(s, "none")).toBe(s);
  });
  it("tightens a step after a good set, stays in between, loosens after a poor one", () => {
    expect(summarise(run([good(1), good(2), good(3), bad(4)]))).toMatchObject({ passed: 3, of: 4, nextMark: 900, step: "tighter", averageMs: 14000, againstUsualMs: -500 });
    expect(summarise(run([good(1), good(2), bad(3), bad(4)]))).toMatchObject({ nextMark: 1000, step: "same" });
    expect(summarise(run([bad(1), good(2), bad(3), bad(4)]))).toMatchObject({ nextMark: 1100, step: "looser" });
  });
  it("stops tightening at the target", () => {
    const s = [1, 2, 3, 4].reduce((a, n) => addSolve(a, good(n), 9), newSet({ size: 4, mark: 500 }));
    expect(summarise(s)).toMatchObject({ nextMark: 500, step: "same", reached: true });
  });
  it("survives JSON; anything it could not judge is refused", () => {
    const s = run([good(1), bad(2)]);
    expect(parseSet(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(addSolve(parseSet(JSON.parse(JSON.stringify(s)))!, good(3), 5).results).toHaveLength(3);
    expect(parseSet({ ...s, rules: [{ measure: "gone", max: 1 }] })).toBeNull();
    expect(parseSet({ ...s, v: 99 })).toBeNull();
    expect(parseSet(null)).toBeNull();
  });
  it("a caller's own goal needs nothing but data", () => {
    const own = { ...flow, id: "lookahead", measure: "pair_gap" as const, guards: ["f2l_time" as const], target: () => 450 };
    expect(createSet({ id: "c", goal: own, level: 12, recent, startedAt: 1 })).toMatchObject({ goal: "lookahead", target: 450, rules: [{ measure: "pair_gap" }, { measure: "f2l_time" }] });
  });
});

describe("goals", () => {
  it("the one with the most room comes first; the session focus's goal wins if it has room", () => {
    expect(rankGoals(GOALS, 12, recent)[0].id).toBe("f2l_flow");
    const cross = recent.map((f) => ({ ...f, units: f.units.map((u) => (u.id === "cross" ? { ...u, pauseMs: 200 } : u)) }));
    expect(rankGoals(GOALS, 12, cross, "cross")[0].id).toBe("cross_flow");
    expect(rankGoals(GOALS, 12, recent, "cross")[0].id).toBe("f2l_flow");
  });
  it("every goal only uses known measures and says its mark", () => {
    for (const g of GOALS) {
      expect([g.measure, ...g.guards].every((m) => m in MEASURES)).toBe(true);
      expect(createSet({ id: "x", goal: g, level: 12, recent, startedAt: 1 }).title).toMatch(/\d\.\d s/);
    }
  });
});
