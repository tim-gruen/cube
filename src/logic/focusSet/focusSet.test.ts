import { describe, expect, it } from "bun:test";
import type { SolveFacts, UnitFacts } from "../insights/types";
import { countBlock } from "../coach/progress";
import type { CoachRow, SolveMark, StoredBlock } from "../coach/types";
import { addSolve, blockSet, createSet, judge, judged, parseSet, rankGoals, removeSolve, startMark, summarise, withBlockSolves } from "./focusSet";
import { longestStop } from "../coach/progress";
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
  it("tightens after a good set, stays in between, loosens after a poor one", () => {
    const close = (n: number) => solve(n, [950, 400, 400, 400]);
    expect(summarise(run([close(1), close(2), close(3), bad(4)]))).toMatchObject({ passed: 3, of: 4, nextMark: 900, step: "tighter", averageMs: 14000 });
    expect(summarise(run([good(1), good(2), bad(3), bad(4)]))).toMatchObject({ nextMark: 1000, step: "same" });
    expect(summarise(run([bad(1), good(2), bad(3), bad(4)]))).toMatchObject({ nextMark: 1100, step: "looser" });
  });
  it("tightens to what the set reached when that is far under the mark", () => {
    const easy = (n: number) => solve(n, [660, 400, 400, 400]);
    expect(summarise(run([easy(1), easy(2), easy(3), bad(4)])).nextMark).toBe(700);
    expect(summarise(run([good(1), good(2), good(3), good(4)])).nextMark).toBe(500);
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
    // as services/focusSet hands them over
    const stops = recent.map((f, i) => ({ ...f, f2lStop: 700 + i * 50 }));
    expect(rankGoals(GOALS, 12, stops)[0].id).toBe("f2l_stops");
    const cross = stops.map((f) => ({ ...f, units: f.units.map((u) => (u.id === "cross" ? { ...u, pauseMs: 200 } : u)) }));
    expect(rankGoals(GOALS, 12, cross, "cross")[0].id).toBe("cross_flow");
    expect(rankGoals(GOALS, 12, stops, "cross")[0].id).toBe("f2l_stops");
  });
  it("every goal only uses known measures and says its mark", () => {
    for (const g of GOALS) {
      expect([g.measure, ...g.guards].every((m) => m in MEASURES)).toBe(true);
      expect(createSet({ id: "x", goal: g, level: 12, recent, startedAt: 1 }).title).toMatch(/\d\.\d s/);
    }
  });
});

describe("a block of the coach's plan", () => {
  const row = (look: number, x: Partial<CoachRow> = {}) =>
    ({ ms: 14000, parts: { mistakes: 0 }, cross: { moves: 7, pause: 0 }, pairs: [{ moves: 0, look: 0 }, { moves: 8, look }, { moves: 8, look: 900 }], oll: { look: 200, exec: 1500 }, pll: { look: 700, exec: 1800 }, ...x }) as unknown as CoachRow;
  const block = (mark: SolveMark, maxMs = 400, target = 3): StoredBlock => ({ id: "b", skill: "first-pair", part: null, title: "", why: "", goal: "", target, need: 2, minutes: 5, spec: { type: "solves", mark, maxMs }, startedAt: 100, done: 0, passed: 0 });
  const make = (b: StoredBlock) => blockSet(b, { id: "s", level: 12, usualMs: null });
  const rows = [row(300), null, row(500), row(0, { pairs: [] }), row(400), row(100)];
  const solved = rows.map((r, i) => ({ id: `s${i}`, timeMs: 14000, row: r }));
  const evidence = { attempts: [], solves: rows.map((r, i) => ({ at: 100 + i, row: r })) };

  it("has the block's mark, count and no guards; the mark is the gap a cuber counts", () => {
    expect(make(block("first_pair"))).toMatchObject({ goal: "first_pair", size: 3, startedAt: 100, source: "coach", title: "First pair within 0.7 s of the cross", rules: [{ measure: "first_pair_gap", max: 700 }] });
    expect(make(block("clean", 0))!.title).toBe("No turn taken back, no wrong pair, no wrong algorithm");
  });
  it("normal solves have no set", () => expect([make(block("any")), make(block("time")), make({ ...block("first_pair"), startedAt: null })]).toEqual([null, null, null]));
  it("counts the same solves the same way as the plan, whatever the mark", () => {
    for (const mark of ["first_pair", "f2l_flow", "f2l_stops", "cross_flow", "last_layer", "clean"] as const)
      for (const target of [2, 3, 10]) {
        const b = block(mark, 400, target);
        const s = withBlockSolves(make(b)!, solved, 9);
        const c = countBlock(b, evidence);
        expect([judged(s).length, judged(s).filter((r) => r.pass).length]).toEqual([c.done, c.passed]);
        expect(s.endedAt !== null).toBe(c.done >= target);
      }
  });
  it("a stop is a stop, before the pair or inside it; a block from before is judged as it was", () => {
    const pair = { slot: null, held: null, case: null, pause: 0, turn: 900, moves: 8, ok: true };
    const moved = row(0, { pairs: [{ ...pair, look: 300, stop: 0 }, { ...pair, look: 100, stop: 1100 }] as CoachRow["pairs"] });
    const of = (mark: SolveMark) => withBlockSolves(make(block(mark, 600, 1))!, [{ id: "a", timeMs: 14000, row: moved }], 9);
    expect(of("f2l_flow").results[0]).toMatchObject({ pass: true, value: 600 });
    expect(of("f2l_stops").results[0]).toMatchObject({ pass: false, value: 1100 });
    expect(of("f2l_stops").title).toBe("No stop over 0.9 s in F2L");
    expect(longestStop(moved)).toEqual({ ms: 800, pair: 2, inside: true });
    // a row from before stops were read still tells its waits
    expect(longestStop({ pairs: [{ ...pair, look: 300 }] })).toEqual({ ms: 300, pair: 1, inside: false });
    expect(longestStop({ pairs: [{ ...pair, look: 300, moves: 0 }] })).toBeNull();
  });
  it("a deleted solve is made up for by the next one", () => {
    const s = withBlockSolves(make(block("first_pair", 400, 2))!, solved, 9);
    expect(s.results.map((r) => r.solveId)).toEqual(["s0", "s1"]);
    expect(withBlockSolves(s, solved.slice(1), 9).results.map((r) => r.solveId)).toEqual(["s1", "s2"]);
    expect(withBlockSolves(s, solved.slice(0, 1), 9).endedAt).toBeNull();
  });
});
