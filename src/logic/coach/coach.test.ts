import { describe, expect, test } from "bun:test";
import "../../testSetup";
import { computeFacts } from "../insights/facts";
import { LEVEL_TARGETS } from "../insights/levels";
import { type HistoryOptions, syntheticHistory } from "../../testing/syntheticHistory";
import { MIN_SOLVES, findingsOf } from "./findings";
import { MIN_GAP, dayOf, gapOf, paceOf, progressOf, shown } from "./goal";
import { type PlanInput, makePlan, replan, subjectsOf } from "./plan";
import { type CoachAttempt, countBlock, shareSolves } from "./progress";
import { practised, weekOf } from "./review";
import { mainRows, rowOf } from "./rows";
import { change, holm, pAbove, t975, tTail } from "./stats";
import type { CoachRow, StoredBlock, StoredPlan } from "./types";

const cache = new Map<string, CoachRow[]>();
function rows(options: HistoryOptions): CoachRow[] {
  const key = JSON.stringify(options);
  if (!cache.has(key)) {
    const h = syntheticHistory(options);
    cache.set(key, mainRows(h.solves.map((s) => rowOf(computeFacts(s, undefined, h.spans.get(s.id) ?? null)!, s)!)));
  }
  return cache.get(key)!;
}
/** Matchers and case tables are built once, on the first solves: slow under load. */
const SLOW = 120_000;
const near = (a: number, b: number, d = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(d);

describe("stats", () => {
  test("Student's t, Welch, Holm", () => {
    near(tTail(2.228, 10), 0.025, 1e-4);
    near(t975(30), 2.042, 1e-3);
    expect(pAbove([1, 1.1, 0.9, 1], 2)).toBeGreaterThan(0.99);
    expect(change([1, 2], [1, 2, 3])).toBeNull();
    const c = change([10, 11, 12, 13], [20, 21, 22, 23])!;
    near(c.diff, 10);
    expect(c.lo).toBeGreaterThan(5);
    expect(holm([0.01, 0.04, 0.03]).map((x) => +x.toFixed(3))).toEqual([0.03, 0.06, 0.06]);
  });
});

describe("the gap", () => {
  test(
    "parts, stages, F2L split and the drawn line each add up to the whole",
    () => {
      const g = gapOf(rows({ seed: 1, solves: 120, days: 12 }), 12)!;
      const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
      near(sum(g.parts.map((p) => p.nowMs)), g.averageMs, 0.01);
      near(sum(g.parts.map((p) => p.overMs)), g.overMs, 0.01);
      near(sum(g.parts.map((p) => p.bestMs)), g.bestQuarterMs, 0.01);
      near(sum(g.stages.map((s) => s.nowMs)), g.averageMs, 0.01);
      near(sum(Object.values(LEVEL_TARGETS[12])), 12000, 0.01);
      near(sum(g.strip.map((s) => s.waitMs + s.turnMs)), g.averageMs, 0.01);
      const f2l = g.parts.filter((p) => p.id.startsWith("f2l")).reduce((a, p) => a + p.overMs, 0);
      near(g.f2l.pausesMs + g.f2l.movesMs + g.f2l.speedMs, f2l, 0.01);
      expect(gapOf(rows({ seed: 1, solves: 120, days: 12 }).slice(0, MIN_GAP - 1), 12)).toBeNull();
    },
    SLOW
  );
  test("rounded for showing, a list still adds up", () => {
    const xs = [2040, 8640, 2340, 3240, -140];
    const tenths = shown(xs, 100);
    expect(tenths.reduce((a, x) => a + x, 0)).toBe(16100);
    tenths.forEach((x, i) => expect(Math.abs(x - xs[i])).toBeLessThan(100));
    expect(shown([], 100)).toEqual([]);
  });
  test(
    "one quantity, one value: the wait before the first pair in the line is the one in the sentence",
    () => {
      const rs = rows({ seed: 7, plants: { firstPairMs: 900 } });
      const wait = gapOf(rs, 12)!.strip.find((s) => s.pair === 1)!.waitMs;
      const f = findingsOf(rs, 12).find((x) => x.id === "first-pair")!;
      expect(f.title).toContain(`You wait ${(wait / 1000).toFixed(1)} s after the cross`);
    },
    SLOW
  );
  test("the pace: no direction without enough days, one only beyond the noise", () => {
    const day = 86_400_000;
    const make = (perDay: number, noise: number) => Array.from({ length: 100 }, (_, i) => ({ at: 1.7e12 + Math.floor(i / 5) * day, ms: 15000 + perDay * Math.floor(i / 5) + noise * Math.sin(i * 12.9898) }));
    expect(paceOf(make(-50, 300).slice(0, 20)).kind).toBe("unknown");
    expect(paceOf(make(-50, 300)).kind).toBe("faster");
    expect(paceOf(make(0, 800)).kind).toBe("level");
    expect(progressOf(make(0, 800).slice(0, 8)).averageMs).toBeNull();
  });
});

describe("findings", () => {
  test(
    "a neutral solver has none",
    () => {
      for (const seed of [1, 2, 5, 9]) expect(findingsOf(rows({ seed }), 12).map((f) => f.id)).toEqual([]);
      expect(findingsOf(rows({ seed: 1 }).slice(0, MIN_SOLVES - 1), 12)).toEqual([]);
    },
    SLOW
  );
  test(
    "finds what was planted",
    () => {
      const f = findingsOf(rows({ seed: 3, plants: { firstPairMs: 550, slots: { BL: 450, BR: 450 }, cases: { "oll:OLL 33": { ms: 1300 }, "pll:Ga": { ms: 1400, see: true } }, warmupMs: 1500 } }), 12);
      expect(f.map((x) => x.id).sort()).toEqual(["cases:oll", "cases:pll", "first-pair", "slots:back", "warm-up"]);
      expect(f.find((x) => x.id === "cases:oll")!.cases!.map((c) => c.name)).toEqual(["OLL 33"]);
      expect(f.find((x) => x.id === "cases:pll")!.cases!.map((c) => [c.name, c.side])).toEqual([["Ga", "see"]]);
      // the size it was planted with, more or less
      expect(f.find((x) => x.id === "first-pair")!.effectMs).toBeGreaterThan(400);
      expect(f.find((x) => x.id === "first-pair")!.effectMs).toBeLessThan(700);
    },
    SLOW
  );
  test(
    "one weakness, one finding",
    () => {
      const ids = (o: HistoryOptions) => findingsOf(rows(o), 12).map((f) => f.id);
      expect(ids({ seed: 4, plants: { slots: { FL: 700 } } })).toEqual(["slots:one:FL"]);
      expect(ids({ seed: 5, plants: { detours: true } })).toEqual(["f2l-moves"]);
      expect(ids({ seed: 4, plants: { rotations: { perSolve: 3, ms: 350 } } })).toEqual(["rotations"]);
      expect(ids({ seed: 4, plants: { crossPauseMs: 600, mistakeShare: 0.6, mistakeMs: 2600 } })).toEqual(["mistakes", "cross-pause"]);
      expect(ids({ seed: 5, plants: { planning: 100 } })).toContain("planning");
      // trained away: history, not advice
      expect(ids({ seed: 6, plants: { firstPairMs: 700 }, later: { from: 0.8, plants: {} } })).toEqual([]);
    },
    SLOW
  );
});

const input = (rs: CoachRow[], over: Partial<PlanInput> = {}): PlanInput => ({
  day: "2026-12-26",
  minutes: 30,
  level: 12,
  rows: rs,
  gap: gapOf(rs, 12),
  findings: findingsOf(rs, 12),
  history: [],
  solves: rs.length,
  minSolves: MIN_GAP,
  ...over,
});
const played = (p: StoredPlan, day: string, passed: number): StoredPlan => ({ ...p, day, blocks: p.blocks.map((b) => ({ ...b, startedAt: Date.parse(day), done: b.target, passed: Math.min(b.target, passed) })) });

describe("the plan", () => {
  // clearly above what a neutral history has to win in F2L turning, or the first block is a coin toss
  const plants = { firstPairMs: 1200 };
  test(
    "15, 30 and 45 minutes; normal solves close it; one subject of a stage",
    () => {
      const rs = rows({ seed: 7, plants });
      const [a, b, c] = ([15, 30, 45] as const).map((minutes) => makePlan(input(rs, { minutes })));
      expect([a, b, c].map((p) => p.blocks.length)).toEqual([2, 3, 4]);
      for (const p of [a, b, c]) {
        expect(p.blocks[0].skill).toBe("first-pair");
        expect(p.blocks.at(-1)!).toMatchObject({ skill: "solves", spec: { type: "solves", mark: "any" }, need: p.blocks.at(-1)!.target });
        expect(new Set(p.blocks.map((x) => x.id)).size).toBe(p.blocks.length);
        for (const x of p.blocks) expect(x.need).toBeLessThanOrEqual(x.target);
        const sum = p.blocks.reduce((t, x) => t + x.minutes, 0);
        expect(Math.abs(sum - p.minutes)).toBeLessThanOrEqual(p.minutes * 0.25);
      }
      expect(makePlan(input(rs))).toEqual(b);
    },
    SLOW
  );
  test(
    "no solves, eight solves: the solves it needs",
    () => {
      for (const n of [0, 8, 24]) {
        const p = makePlan(input(rows({ seed: 7, plants }).slice(0, n), { gap: null, findings: [], solves: n }));
        expect(p.blocks.map((b) => [b.skill, b.target])).toEqual([["solves", Math.min(12, 25 - n)]]);
      }
    },
    SLOW
  );
  test(
    "the mark: on after two passed days, back after a poor one, else the same",
    () => {
      const rs = rows({ seed: 7, plants });
      const p = makePlan(input(rs));
      const markOf = (x: StoredPlan) => (x.blocks[0].spec as { maxMs: number }).maxMs;
      const next = (history: StoredPlan[]) => markOf(makePlan(input(rs, { history })));
      expect(next([played(p, "2026-12-24", 9)])).toBe(markOf(p));
      expect(next([played(p, "2026-12-24", 9), played(p, "2026-12-25", 8)])).toBeLessThan(markOf(p));
      expect(next([played(p, "2026-12-25", 1)])).toBeGreaterThan(markOf(p));
      expect(next([played(p, "2026-12-25", 5)])).toBe(markOf(p));
    },
    SLOW
  );
  test(
    "the focus stays while it is worth it; the second subject changes",
    () => {
      const rs = rows({ seed: 1 });
      const all = subjectsOf(input(rs));
      expect(all.length).toBeGreaterThan(2);
      const p = makePlan(input(rs));
      const q = makePlan(input(rs, { history: [played(p, "2026-12-25", 8)] }));
      expect(q.blocks[0].skill).toBe(p.blocks[0].skill);
      const other = { ...p, blocks: p.blocks.map((b, i) => (i === 0 ? { ...b, skill: all[1].skill } : b)) };
      const stays = all[1].reachMs >= all[0].reachMs * 0.6;
      expect(makePlan(input(rs, { history: [played(other, "2026-12-25", 8)] })).blocks[0].skill).toBe(stays ? all[1].skill : all[0].skill);
    },
    SLOW
  );
  test(
    "changing the length keeps what was started",
    () => {
      const rs = rows({ seed: 7, plants });
      const p = makePlan(input(rs));
      p.blocks[0] = { ...p.blocks[0], startedAt: 5, done: 3, passed: 2 };
      const q = replan(p, makePlan(input(rs, { minutes: 45 })));
      expect(q.blocks[0]).toEqual(p.blocks[0]);
      expect(q.blocks.length).toBe(4);
      expect(q.blocks.at(-1)!.skill).toBe("solves");
      expect(new Set(q.blocks.map((b) => b.id)).size).toBe(4);
    },
    SLOW
  );
});

describe("progress", () => {
  const block = (over: Partial<StoredBlock>): StoredBlock => ({ id: "b", skill: "cross", part: "cross", title: "", why: "", goal: "", target: 3, need: 2, minutes: 5, spec: { type: "cross", level: 5, bottom: "U", maxPauseMs: 400, maxMoves: 8 }, startedAt: 1000, done: 0, passed: 0, ...over });
  const at = (...ms: number[]) => ms.map((relativeMs) => ({ move: "R", relativeMs, timestamp: relativeMs, phase: "active" as const }));
  const attempt = (over: Partial<CoachAttempt>): CoachAttempt => ({ endedAt: 2000, type: "cross", face: "U", targetLength: 5, timeMs: 2000, moveCount: 6, isDNF: false, moves: at(0, 200, 500), ...over });
  test("crosses: only its own level, colour and time; the first tries only", () => {
    const attempts = [
      attempt({ endedAt: 500 }),
      attempt({ face: "D" }),
      attempt({ targetLength: 6 }),
      attempt({ endedAt: 2001 }),
      attempt({ endedAt: 2002, moves: at(0, 700) }),
      attempt({ endedAt: 2003, moveCount: 9 }),
      attempt({ endedAt: 2004 }),
    ];
    expect(countBlock(block({}), { attempts, solves: [] })).toEqual({ done: 3, passed: 1 });
    expect(countBlock(block({ startedAt: null }), { attempts, solves: [] })).toEqual({ done: 0, passed: 0 });
    // given up: a try, and not a good one, however short it was
    expect(countBlock(block({}), { attempts: [attempt({ trainMode: "plan", passed: false, isDNF: true, moveCount: 1, longestPauseMs: 0 })], solves: [] })).toEqual({ done: 1, passed: 0 });
    // what the block asks for, not the trainer's own pass mark (another one, once the block is left); a solution looked at is no pass
    const plan = [attempt({ trainMode: "plan", passed: false }), attempt({ trainMode: "plan", passed: true, moveCount: 12 }), attempt({ trainMode: "plan", passed: false, hintUsed: true })];
    expect(countBlock(block({}), { attempts: plan, solves: [] })).toEqual({ done: 3, passed: 1 });
  });
  test("once more is no try, given up is one that did not pass; F2L counts as the block opens it, the other slots solved", () => {
    const attempts = [attempt({ isDNF: true }), attempt({ retry: true }), attempt({})];
    expect(countBlock(block({}), { attempts, solves: [] })).toEqual({ done: 2, passed: 1 });
    const f2l = (slots: ("FR" | "FL" | "BR" | "BL")[]) => {
      const spec = { type: "f2l" as const, slots, bottom: "U", mark: "time" as const, max: 4500 };
      return countBlock(block({ spec }), { attempts: ["solved", "free", undefined].map((slot) => attempt({ type: "f2l", slots, slot })), solves: [] }).done;
    };
    expect(f2l(["BR", "BL"])).toBe(2);
    // no other slots: the same thing
    expect(f2l(["FR", "FL", "BR", "BL"])).toBe(3);
  });
  test("a solve counts for one block only: the one started last that still has room", () => {
    const solves = (id: string, startedAt: number | null, target: number) => block({ id, startedAt, target, spec: { type: "solves", mark: "any", maxMs: 0 } });
    const blocks = [solves("a", 1000, 3), solves("b", 2000, 2), solves("c", null, 5), block({ id: "cross" })];
    const shared = shareSolves(blocks, [500, 2500, 1500, 2600, 2700, 2800, 2900].map((at) => ({ at })));
    expect([...shared].map(([id, s]) => [id, s.map((x) => x.at)])).toEqual([
      ["b", [2500, 2600]],
      ["a", [1500, 2700, 2800]],
    ]);
    // one that cannot say anything about the mark takes no place
    expect(shareSolves(blocks, [2500, 2600, 2700, 2800].map((at) => ({ at })), (_, s) => s.at !== 2500).get("b")!.map((x) => x.at)).toEqual([2500, 2600, 2700]);
  });
  test("F2L, recognition, drills, solves", () => {
    const f2l = attempt({ type: "f2l", targetLength: 0, slots: ["BL", "BR"], timeMs: 4000 });
    expect(countBlock(block({ spec: { type: "f2l", slots: ["BR", "BL"], bottom: "U", mark: "time", max: 4500 } }), { attempts: [f2l], solves: [] })).toEqual({ done: 1, passed: 1 });
    // the lookahead drill judges itself; its tries are not the F2L trainer's, nor the other way round
    const drilled = [true, false].map((passed) => attempt({ type: "lookahead", face: "D", slots: ["FR", "FL", "BR", "BL"], passed }));
    const whole = attempt({ type: "f2l", slots: ["FR", "FL", "BR", "BL"] });
    expect(countBlock(block({ spec: { type: "lookahead" } }), { attempts: [...drilled, whole], solves: [] })).toEqual({ done: 2, passed: 1 });
    expect(countBlock(block({ spec: { type: "f2l", slots: ["FR", "FL", "BR", "BL"], bottom: "U", mark: "time", max: 4500 } }), { attempts: [...drilled, whole], solves: [] })).toEqual({ done: 1, passed: 1 });
    const see = [900, 1300].map((recognitionMs) => attempt({ type: "pll", virtual: true, recognitionMs }));
    expect(countBlock(block({ spec: { type: "recog", kind: "pll", bottom: "U", maxMs: 1000 } }), { attempts: see, solves: [] })).toEqual({ done: 2, passed: 1 });
    const drill = () => [{ ms: 1000, wrong: false }, { ms: 1000, wrong: true }, { ms: 2000, wrong: false }];
    expect(countBlock(block({ spec: { type: "drill", kind: "pll", name: "Ga", maxMs: 1500 } }), { attempts: [], solves: [], drill })).toEqual({ done: 3, passed: 1 });
    // a solve that has not been read yet counts, and passes once it has
    expect(countBlock(block({ spec: { type: "solves", mark: "time", maxMs: 15000 } }), { attempts: [], solves: [{ at: 1500, row: null }, { at: 1600, row: { ms: 14000 } as CoachRow }, { at: 900, row: null }] })).toEqual({ done: 2, passed: 1 });
  });
});

describe("the review", () => {
  test(
    "a habit trained away shows; one that stayed is within the noise",
    () => {
      const rs = rows({ seed: 6, plants: { firstPairMs: 700 }, later: { from: 0.8, plants: {} } });
      const since = [...rs].reverse()[320].at - 1000;
      const plan = (skill: "first-pair" | "recog:oll"): StoredPlan => ({ day: dayOf(since), minutes: 15, level: 12, blocks: [{ id: skill, skill, part: null, title: "", why: "", goal: "", target: 10, need: 7, minutes: 8, spec: { type: "solves", mark: "any", maxMs: 0 }, startedAt: since, done: 10, passed: 8 }] });
      const [a, b] = practised([plan("first-pair"), plan("recog:oll")], rs);
      expect(a.verdict).toBe("faster");
      expect(a.change!.diff).toBeLessThan(-400);
      expect(a.nAfter).toBeGreaterThan(50);
      expect(b.verdict).toBe("noise");
      expect(practised([plan("first-pair")], rs.filter((r) => r.at < since))[0].verdict).toBe("wait");
      const w = weekOf(rs, [], subjectsOf(input(rs)), rs[0].at);
      expect(w.solves).toBeGreaterThan(20);
      expect(w.better.map((p) => p.id)).toContain("f2l_wait");
      expect(w.worse).toEqual([]);
      expect(weekOf(rs.slice(0, 10), [], [], rs[0].at).total).toBeNull();
      // only this week's solves read: the total still comes from all the times, the parts have to wait
      const few = weekOf(rs.slice(0, w.solves), [], [], rs[0].at, rs);
      expect([few.solves, few.earlier, few.total]).toEqual([w.solves, w.earlier, w.total]);
      expect(few.better).toEqual([]);
    },
    SLOW
  );
});
