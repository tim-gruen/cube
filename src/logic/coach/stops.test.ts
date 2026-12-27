import { describe, expect, it, test } from "bun:test";
import "../../testSetup";
import { LEVEL_PARTS } from "../insights/levels";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import { rng } from "../../testing/madeSolve";
import { crossTable, tableInSteps } from "../crossTraining/shortScramble";
import { crossKey } from "../crossCoach/crossModel";
import { findingsOf } from "./findings";
import { gapOf } from "./goal";
import type { PracticeRef } from "../practice/howTo";
import { type PlanInput, draftBlock, makePlan, stepSpec, subjectsOf } from "./plan";
import { type CoachAttempt, countBlock } from "./progress";
import { bestChange, lookBack, practised, weeksText } from "./review";
import { drillOf, endText, stopsText } from "./session";
import type { CoachRow, PairRow, StoredBlock, StoredPlan } from "./types";

// Made-up solves, row by row: what lies in a solve is what the test says and nothing else.

const DAY = 86_400_000;
const TODAY = "2026-12-27";
const noon = Date.parse(`${TODAY}T12:00:00Z`);

interface Made {
  /** All waits before the pairs, all stops inside them, ms over the allowance. */
  before?: number;
  inside?: number;
  seeOll?: number;
  cross?: { least: number; extra: number };
}
/** `n` solves, newest first, ten a day. */
function solvesOf(n: number, seed: number, made: (k: number, r: ReturnType<typeof rng>) => Made, last = noon): CoachRow[] {
  const r = rng(seed);
  const { byLength } = crossTable();
  const L = LEVEL_PARTS[12];
  return Array.from({ length: n }, (_, k): CoachRow => {
    const m = made(k, r);
    const near = (x: number) => Math.max(0, Math.round(x * (1 + r.normal() * 0.25)));
    const [before, inside] = [near(m.before ?? L.f2lBetween), near(m.inside ?? L.f2lInside)];
    const c = m.cross ?? { least: 5, extra: 1 };
    const pool = byLength[c.least];
    const moves = c.least + c.extra;
    const pair = (k2: number): PairRow => ({ slot: null, held: null, case: null, look: before / 4, pause: k2 === 1 ? inside : 0, turn: 1100, moves: 8, stop: k2 === 1 && inside >= 300 ? inside + TURN_ALLOWANCE_MS : 0, ok: true });
    const cross = near(200 * moves);
    const seeOll = near(m.seeOll ?? L.ollRecog);
    const parts = { cross, f2l_wait: before + inside, f2l_turn: 4400, oll_recog: seeOll, oll_exec: 1500, pll_recog: 500, pll_exec: 1840, auf: 250, mistakes: 200, stop: 0 };
    return {
      id: `s${last}-${k}`,
      at: last - Math.floor(k / 10) * DAY - (k % 10) * 60_000,
      ms: Object.values(parts).reduce((a, b) => a + b, 0),
      pop: "CFOP|0|cube",
      parts,
      face: "U",
      cross: { moves, pause: 0, ok: true, from: crossKey(pool[Math.floor(r.next() * pool.length)]) },
      pairs: [0, 1, 2, 3].map(pair),
      oll: { case: null, look: seeOll, exec: 1500, ok: true },
      pll: { case: null, look: 500, exec: 1840, ok: true },
      wrong: { undo: 200, pair: 0, alg: 0, auf: 0 },
      wrongIn: { cross: 0, f2l: 200, oll: 0, pll: 0 },
      slips: [],
      lastAuf: 0,
      rotation: null,
      planMs: null,
    } as CoachRow;
  });
}
const input = (rows: CoachRow[], x: Partial<PlanInput> = {}): PlanInput => ({ day: "2026-12-28", minutes: 45, level: 12, rows, gap: gapOf(rows, 12), findings: findingsOf(rows, 12), history: [], solves: rows.length, minSolves: 50, ...x });

test("the table of all crosses in steps is the same table", () => {
  // whichever came first in this run: both end in the one that is kept
  for (const _ of tableInSteps());
  expect(crossTable().byLength.map((x) => x.length)).toEqual([1, 15, 158, 1394, 9809, 46381, 97254, 34966, 102]);
});

// ─── where the stops are ───

test("more over the aim inside the pairs than before them: the whole pair is decided first, and the solves count every stop", () => {
  const rows = solvesOf(80, 1, () => ({ before: 1100, inside: 800 }));
  const p = makePlan(input(rows));
  expect(drillOf(p)).toMatchObject({ skill: "slots:moves", part: "f2l_wait", how: { id: "pair-stop" } });
  expect(drillOf(p)!.why).toMatch(/^You stop for 0\.\d s inside your pairs, and sub-12 has about 0\.4 s\./);
  expect(p.blocks[1].spec).toMatchObject({ type: "solves", mark: "f2l_stops" });
  // a mark half of the solver's own solves reach already
  const { maxMs } = p.blocks[1].spec as { maxMs: number };
  const passed = rows.slice(0, 50).filter((r) => r.pairs.every((x) => x.look <= maxMs && (x.stop ?? 0) - TURN_ALLOWANCE_MS <= maxMs)).length;
  expect(passed).toBeGreaterThanOrEqual(25);
  expect(passed).toBeLessThan(40);
  // the waits are what is over: looking ahead, as before
  expect(drillOf(makePlan(input(solvesOf(80, 1, () => ({ before: 2100, inside: 400 })))))).toMatchObject({ skill: "lookahead" });
  // about the same: no reason to change
  expect(drillOf(makePlan(input(solvesOf(80, 1, () => ({ before: 1500, inside: 700 })))))).toMatchObject({ skill: "lookahead" });
});

const drillOn = (day: string, x: Partial<StoredBlock> = {}): StoredPlan => ({
  day,
  minutes: 45,
  level: 12,
  blocks: [{ id: day, skill: "lookahead", part: "f2l_wait", title: "12 F2Ls to a beat", why: "", goal: "", target: 12, need: 8, minutes: 13, spec: { type: "lookahead" }, startedAt: Date.parse(`${day}T10:00Z`), done: 12, passed: 9, ...x }],
});

test("the focus of the last days goes over to the other side of the same stops", () => {
  // the cross is proven and dearer than nothing, yet the evening before was about the stops in F2L
  const rows = solvesOf(80, 2, (k) => ({ before: 1100, inside: 1100, cross: k % 2 ? { least: 6, extra: 3 } : { least: 5, extra: 0 } }));
  expect(drillOf(makePlan(input(rows, { history: [drillOn("2026-12-27")] })))).toMatchObject({ how: { id: "pair-stop" } });
});

test("waits that only moved into the pairs are no success, and the next plan goes there", () => {
  const history = ["2026-12-24", "2026-12-25", "2026-12-26"].map((d) => drillOn(d));
  const since = Date.parse("2026-12-24T09:00Z");
  const all = (inside: number) => [...solvesOf(30, 3, () => ({ before: 900, inside }), Date.parse("2026-12-26T20:00Z")).filter((r) => r.at > since), ...solvesOf(80, 4, () => ({ before: 2400, inside: 500 }), since - DAY)];
  const moved = all(1700);
  const [p] = practised(history, moved, noon);
  expect(p).toMatchObject({ skill: "lookahead", verdict: "faster" });
  expect(p.moved!.after).toBeGreaterThan(p.moved!.before);
  expect(weeksText(p)).toMatch(/the waiting between pairs went from \d\.\d to \d\.\d s\. But the stops inside your pairs went from \d\.\d to \d\.\d s\.$/);
  expect(bestChange([p], noon)).toBeNull();
  expect(lookBack(history, moved, noon).moved).toBe(true);
  expect(drillOf(makePlan(input(moved, { history, moved: true })))!.why).toStartWith("The waits before your pairs got shorter, and the stops inside them longer.");
  // the stops stayed what they were: a success
  const [q] = practised(history, all(500), noon);
  expect([q.verdict, q.moved]).toEqual(["faster", undefined]);
  expect(bestChange([q], noon)).not.toBeNull();
});

test("the end says where the long stops of today were, and claims no change", () => {
  const b = (mark: "f2l_flow" | "f2l_stops") => ({ spec: { type: "solves", mark, maxMs: 600 } }) as const;
  const day = (inside: number, before: number) => solvesOf(20, 5, () => ({})).map((r, k) => ({ ...r, pairs: r.pairs.map((p, i) => ({ ...p, look: i === 2 && k < before ? 1000 : 100, stop: i === 1 && k >= 20 - inside ? 1300 : 0 })) }));
  expect(stopsText(b("f2l_stops"), day(12, 4))).toBe("Today's long stops were mostly inside the pairs: over 0.9 s in 12 of 20 solves, and before a pair in 4.");
  expect(stopsText(b("f2l_stops"), day(6, 9))).toBe("The long stops were before a pair in 9 solves and inside one in 6.");
  // a set of the old kind passed those
  expect(stopsText(b("f2l_flow"), day(6, 9))).toBe("But in 6 of these 20 solves you stopped over 0.9 s inside a pair.");
  expect(stopsText(b("f2l_stops"), day(3, 9))).toBe("");
  expect(stopsText(b("f2l_stops"), day(5, 0).slice(-6))).toBe("");
  const today = drillOn(TODAY);
  const next = makePlan(input(solvesOf(80, 1, () => ({ before: 1100, inside: 800 }))));
  expect(endText(today, 30 * 60_000, next).at(-1)).toBe("Next time: Shorter pairs, then solves with one task: decide the whole pair before its first turn.");
});

// ─── what is worth a block ───

test("a part a rounding over its typical value gets no block; its minutes go to the solves", () => {
  const rows = (seeOll: number) => solvesOf(80, 6, () => ({ before: 2100, inside: 400, seeOll, cross: { least: 5, extra: 1 } }));
  const oll = (seeOll: number) => subjectsOf(input(rows(seeOll))).find((s) => s.skill === "ll-flow");
  expect(oll(370)).toBeUndefined();
  expect(oll(600)).toBeDefined();
  const p = makePlan(input(rows(370)));
  expect(p.blocks.map((x) => x.skill)).toEqual(["lookahead", "solves:f2l_stops"]);
  expect(p.blocks[1].target).toBe(28);
});

// ─── the long crosses ───

const LENGTHS = [4, 5, 5, 6, 6, 6, 7];
test("long crosses that cost more than their length are named, with the exercise for them", () => {
  const rows = solvesOf(120, 7, (_, r) => {
    const least = r.pick(LENGTHS);
    return { cross: { least, extra: least >= 6 ? r.pick([1, 2, 3]) : r.pick([0, 0, 1]) } };
  });
  const f = findingsOf(rows, 12).find((x) => x.id === "cross-long")!;
  expect(f.title).toMatch(/^A cross that needs 6 turns or more takes you \d\.\d turns too many and \d\.\d s, a shorter one \d\.\d and \d\.\d s\./);
  expect(["cross-along", "cross-bottom-turn"]).toContain(f.how!.id);
  const s = (x: Partial<PlanInput>) => makePlan(input(rows, x)).blocks.find((b) => b.skill === "cross")!;
  expect(["cross-along", "cross-bottom"]).toContain(s({}).spec.type);
  // both exercises passed: crosses of a real length
  expect(s({ passed: ["along", "bottom"] }).spec).toMatchObject({ type: "cross", level: 6 });
  expect(s({ passed: ["along"] }).spec).toMatchObject({ type: "cross-bottom" });
});

test("the idea that is missing is the one whose crosses take the turns", async () => {
  const { needsIdea } = await import("../crossTraining/ideaDrill");
  const { byLength } = crossTable();
  const r = rng(11);
  const key = (idea: "along" | "bottom") => {
    const rows = solvesOf(120, 8, (k) => ({ cross: { least: k % 3 ? 6 : 5, extra: 0 } }));
    return rows.map((row, k) => {
      if (k % 3 === 0) return row;
      const at = byLength[6][Math.floor(r.next() * byLength[6].length)];
      const moves = needsIdea(at, idea) ? 9 : 6;
      return { ...row, cross: { ...row.cross, moves, from: crossKey(at) }, parts: { ...row.parts, cross: moves * 200 } };
    });
  };
  expect(findingsOf(key("bottom"), 12).find((x) => x.id === "cross-long")!.how).toEqual({ id: "cross-bottom-turn" });
  expect(findingsOf(key("along"), 12).find((x) => x.id === "cross-long")!.how).toEqual({ id: "cross-along" });
});

test("whoever loses as much on short crosses as on long ones hears nothing of it", () => {
  let said = 0;
  for (let seed = 0; seed < 60; seed++) {
    const rows = solvesOf(100, 100 + seed, (_, r) => ({ cross: { least: r.pick(LENGTHS), extra: r.pick([0, 1, 1, 2, 3]) } }));
    if (findingsOf(rows, 12).some((x) => x.id === "cross-long")) said++;
  }
  expect(said).toBeLessThanOrEqual(2);
  // without scrambles nothing is asked
  const blind = solvesOf(100, 9, () => ({ cross: { least: 6, extra: 3 } })).map((r) => ({ ...r, cross: { ...r.cross, from: undefined } }));
  expect(findingsOf(blind, 12).some((x) => x.id === "cross-long")).toBe(false);
});

describe("shorter pairs against the stops inside them: a goal of its own", () => {
  const how = { id: "pair-stop" } as const;
  const tryOf = (longestMs: number, i: number, evenMs = 200) => ({ endedAt: Date.parse("2026-12-20T18:00Z") + i, type: "f2l", face: "U", slots: ["FR", "FL", "BR", "BL"], slot: "solved", timeMs: 9000, moveCount: 30, isDNF: false, pairStops: { longestMs, evenMs, of: 4, stops: [] } }) as unknown as CoachAttempt;
  const rows = solvesOf(60, 1, () => ({ before: 900, inside: 900 }));
  const draft = (over: object = {}, h: PracticeRef = how) => draftBlock("slots:moves", { rows, level: 12, history: [], ...over } as Parameters<typeof draftBlock>[1], true, h);

  it("is named and judged by the stops; too many turns stays its own exercise", () => {
    const b = draft();
    expect(b.title).toBe("12 F2Ls without a stop inside a pair");
    expect(b.goal).toMatch(/^No stop over [\d.]+ s inside a pair, in 8 of 12\. Look as long as you like/);
    expect(b.spec).toMatchObject({ type: "f2l", mark: "stops" });
    expect(draft({}, { id: "f2l-moves" }).spec).toMatchObject({ mark: "moves" });
  });
  it("starts from what was reached, between 0.6 and 1.0 s", () => {
    const max = (ms: number) => (draft({ attempts: Array.from({ length: 12 }, (_, i) => tryOf(ms, i)) }).spec as { max: number }).max;
    expect([max(300), max(610), max(780), max(3000)]).toEqual([600, 700, 800, 1000]);
  });
  it("counts what has no stop, at an even turn that is not too slow; what cannot be read is done again", () => {
    const d = draft({ attempts: Array.from({ length: 12 }, (_, i) => tryOf(300, i)) });
    const block = { ...d, id: "x", skill: "slots:moves", part: "f2l_wait", why: "", done: 0, passed: 0, startedAt: 1 } as unknown as StoredBlock;
    const unread = { ...tryOf(300, 4), pairStops: undefined } as CoachAttempt;
    expect(countBlock(block, { attempts: [tryOf(500, 1), tryOf(900, 2), tryOf(500, 3, 480), unread], solves: [] })).toEqual({ done: 3, passed: 1 });
    const now = stepSpec({ ...(d.spec as object), max: 1000 } as typeof d.spec, "easier", 12);
    expect(now).toBeNull();
    expect(stepSpec(d.spec, "easier", 12)?.words).toBe("a stop inside a pair may last 0.7 s");
  });
  it("a mark of the turns is no mark of the stops", () => {
    const old = { day: "2026-12-26", blocks: [{ ...draft({}, { id: "f2l-moves" }), id: "x", skill: "slots:moves", part: "f2l_wait", why: "", done: 12, passed: 12, startedAt: 1 }] } as unknown as StoredPlan;
    expect(draft({ history: [old] }).spec).toEqual(draft().spec);
  });
});

describe("last pairs into the OLL: a mark one can reach that means something", () => {
  const rows = solvesOf(60, 1, () => ({ before: 900, inside: 400 }));
  const tries = (ms: number[]) => ms.map((waitMs, i) => ({ endedAt: 1000 - i, type: "ll-flow", flow: { waitMs }, isDNF: false }) as unknown as CoachAttempt);
  const max = (attempts: CoachAttempt[], history: StoredPlan[] = []) => (draftBlock("ll-flow", { rows, level: 12, history, attempts }).spec as { maxMs: number }).maxMs;
  const spread = (mid: number) => tries([-250, -150, -100, -50, 0, 50, 100, 200, 400, 1500].map((d) => mid + d));
  it("half of the last tries reach it, and it never goes under what the goal needs in a solve", () => {
    expect([max(spread(1100)), max(spread(700)), max(spread(400))]).toEqual([1200, 800, 600]);
  });
  it("a block that went badly does not leave its mark behind", () => {
    const was = (maxMs: number, passed: number) => [{ day: "2026-12-26", blocks: [{ id: "x", skill: "ll-flow", part: "oll_recog", why: "", startedAt: 1, done: 12, target: 12, need: 8, passed, spec: { type: "ll-flow", maxMs } }] }] as unknown as StoredPlan[];
    expect(max(spread(700), was(700, 4))).toBe(800);
    expect(max(spread(700), was(800, 9))).toBe(700);
  });
  it("into the PLL it goes no lower than the PLL's own goal", () => {
    expect(stepSpec({ type: "ll-flow", into: "pll", maxMs: 800 }, "harder", 12)).toBeNull();
  });
});
