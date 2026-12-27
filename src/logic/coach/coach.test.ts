import { describe, expect, test } from "bun:test";
import "../../testSetup";
import { computeFacts } from "../insights/facts";
import { LEVEL_TARGETS } from "../insights/levels";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import { type HistoryOptions, syntheticHistory } from "../../testing/syntheticHistory";
import { type Finding, MIN_SOLVES, findingsOf } from "./findings";
import { MIN_GAP, dayOf, gapOf, paceOf, progressOf, shown } from "./goal";
import { type PlanInput, atStep, draftBlock, firstMark, makePlan, replan, markFor, smallOf, subjectsOf, tuned } from "./plan";
import { type CoachAttempt, countBlock, shareSolves, solveTry } from "./progress";
import { casesOf } from "./cases";
import { blockSet } from "../focusSet/focusSet";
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
      expect(f.title).toContain(`You wait ${((wait + TURN_ALLOWANCE_MS) / 1000).toFixed(1)} s after the cross`);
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
      const f = findingsOf(rows({ seed: 3, plants: { firstPairMs: 550, slots: { BL: 450, BR: 450 }, cases: { "oll:OLL 33": { ms: 2000 }, "oll:OLL 44": { ms: 2000 }, "pll:Ga": { ms: 1400, see: true } }, warmupMs: 1500 } }), 12);
      expect(f.map((x) => x.id).sort()).toEqual(["cases:oll", "cases:pll", "first-pair", "slots:back", "warm-up"]);
      expect(f.find((x) => x.id === "cases:oll")!.cases!.map((c) => c.name)).toEqual(["OLL 33", "OLL 44"]);
      expect(f.find((x) => x.id === "cases:pll")!.cases!.map((c) => [c.name, c.side])).toEqual([["Ga", "see"]]);
      // the size it was planted with, more or less
      expect(f.find((x) => x.id === "first-pair")!.effectMs).toBeGreaterThan(400);
      expect(f.find((x) => x.id === "first-pair")!.effectMs).toBeLessThan(700);
    },
    SLOW
  );
  test(
    "a slow slot is named as it was held; solves in which that is not known are not counted with it",
    () => {
      const made = rows({ seed: 4, plants: { slots: { FL: 700 } } });
      // always turned by y' before F2L: what is front left by its colours is at the back left in the hands
      const AS_HELD = { FL: "BL", BL: "BR", BR: "FR", FR: "FL" } as const;
      const held = made.map((r) => ({ ...r, pairs: r.pairs.map((p) => ({ ...p, held: p.slot && AS_HELD[p.slot] })) }));
      const slots = (rs: CoachRow[]) => findingsOf(rs, 12).filter((f) => f.id.startsWith("slots:"));
      expect(slots(held).map((f) => f.id)).toEqual(["slots:one:BL"]);
      expect(slots(held)[0].evidence.join(" ")).toMatch(/^The back left pair takes you \d\.\d s on average, the others \d\.\d s\.$/);
      const mixed = slots(held.map((r, i) => (i % 4 ? r : { ...r, pairs: r.pairs.map((p) => ({ ...p, held: null })) })));
      expect(mixed.map((f) => f.id)).toEqual(["slots:one:BL"]);
      expect(mixed[0].n).toBeLessThan(slots(held)[0].n);
      // nobody knows: by colours, and it says so
      expect(slots(made)[0].evidence.join(" ")).toContain("as at the start of an F2L");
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
      expect(ids({ seed: 4, plants: { crossPauseMs: 1000, mistakeShare: 0.6, mistakeMs: 3200 } })).toEqual(["mistakes", "cross-pause"]);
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
    "15, 30 and 45 minutes: one weakness, drilled and then tried in timed solves; a second drill only in 45",
    () => {
      const rs = rows({ seed: 7, plants });
      const [a, b, c] = ([15, 30, 45] as const).map((minutes) => makePlan(input(rs, { minutes })));
      expect(a.blocks.map((x) => x.skill)).toEqual(["first-pair", "solves:first_pair"]);
      expect(b.blocks.map((x) => x.skill)).toEqual(["first-pair", "solves:first_pair"]);
      expect(c.blocks.map((x) => x.skill).slice(0, 2)).toEqual(["first-pair", "solves:first_pair"]);
      expect(c.blocks).toHaveLength(3);
      for (const p of [a, b, c]) {
        expect(new Set(p.blocks.map((x) => x.id)).size).toBe(p.blocks.length);
        for (const x of p.blocks) {
          expect(x.need).toBeLessThanOrEqual(x.target);
          // none too short to be of use
          expect(x.minutes).toBeGreaterThanOrEqual(6);
        }
        const sum = p.blocks.reduce((t, x) => t + x.minutes, 0);
        expect(Math.abs(sum - p.minutes)).toBeLessThanOrEqual(p.minutes * 0.25);
      }
      expect(makePlan(input(rs))).toEqual(b);
    },
    SLOW
  );
  test(
    "pauses in F2L: the step of the lookahead drill the solver is at, with its own words",
    () => {
      const rs = rows({ seed: 3, solves: 300, days: 30, plants: { pairWaitMs: 450 } });
      const first = (over: Partial<PlanInput>) => makePlan({ ...input(rs, { minutes: 15 }), ...over }).blocks[0];
      expect(first({ step: "find" })).toMatchObject({ how: { id: "find-first" }, spec: { type: "lookahead", step: "find" }, target: 8, need: 6 });
      expect(first({ step: "two" })).toMatchObject({ how: { id: "two-in-one" }, spec: { type: "lookahead", step: "two" }, title: "8 F2Ls two pairs at a time" });
      expect(first({ step: "beat" }).spec).toEqual({ type: "lookahead" });
      expect(first({ step: "beat" })).toEqual(first({}));
      expect(first({ step: "find" }).goal).toBe("No stop inside a pair and no turns for nothing, in 6 of 8");
      expect(first({ step: "find", show: true }).goal).toBe("The next pair found, and no stop inside this one, in 6 of 8");
      // looking is free while finding is new: the solves are slow and ask for no wait
      const after = (step: "find" | "two" | "beat") => makePlan({ ...input(rs, { minutes: 15 }), step }).blocks[1];
      for (const step of ["find", "two"] as const) expect(after(step)).toMatchObject({ skill: "solves:f2l_inside", title: "4 slow solves", goal: "No stop inside a pair, in 3 of 4", why: "Do not stop inside a pair, and look for the next corner while it goes in.", spec: { mark: "f2l_inside" } });
      expect(after("beat").spec).toMatchObject({ mark: "f2l_stops" });
      const set = blockSet({ ...after("find"), startedAt: 1 }, { id: "s", level: 12, usualMs: null })!;
      expect(set.title).toBe("No stop inside a pair");
    },
    SLOW
  );
  const seenLate = Object.fromEntries((["oll", "pll"] as const).flatMap((k) => casesOf(k).map((c) => [`${k}:${c.name}`, { ms: 700, see: true }])));
  const lateOnly = (k: string) => Object.fromEntries(Object.entries(seenLate).filter(([id]) => id.startsWith(`${k}:`)).map(([id, v]) => [id, { ...v, ms: 2600 }]));
  const weak: [string, HistoryOptions["plants"], string[]][] = [
    ["first pair", { firstPairMs: 1200 }, ["cross-pair", "first_pair"]],
    ["pauses", { pairWaitMs: 450 }, ["lookahead", "f2l_stops"]],
    ["last layer", { cases: seenLate }, ["recog", "last_layer"]],
    ["OLL alone", { cases: lateOnly("oll") }, ["ll-flow", "last_layer"]],
    ["PLL alone", { cases: lateOnly("pll") }, ["recog", "last_layer"]],
    ["cross", { crossPauseMs: 900 }, ["cross", "cross_flow"]],
  ];
  for (const [name, plant, [drill, solveMark]] of weak)
    test(
      `weak ${name}: its drill, then its mark, one the solver can reach, in the words of the set`,
      () => {
        const rs = rows({ seed: 3, solves: 300, days: 30, plants: plant });
        const { blocks } = makePlan(input(rs, { minutes: 15 }));
        expect(blocks[0].spec.type).toBe(drill as "cross");
        const { spec } = blocks[1];
        if (spec.type !== "solves") throw new Error("no solves");
        expect(spec.mark).toBe(solveMark as "any");
        const passed = rs.slice(0, 50).filter((r) => solveTry(spec, r).pass).length / 50;
        // solving as always must not pass (5 of 8), and it must not be out of reach either
        expect(passed).toBeGreaterThan(0.15);
        expect(passed).toBeLessThan(0.6);
        const set = blockSet({ ...blocks[1], startedAt: 1 }, { id: "s", level: 12, usualMs: null })!;
        expect(blocks[1].goal).toBe(`${set.title}, in 5 of 8`);
      },
      SLOW
    );
  test(
    "the cross is today's subject and an idea is missing: its exercise, with what shows it; else the crosses as before",
    () => {
      const rs = rows({ seed: 3, solves: 300, days: 30, plants: { crossPauseMs: 900 } });
      const text = "Turning the bottom before the end: you did it in 3 of the last 12 crosses that need it.";
      const [b, ...after] = makePlan(input(rs, { minutes: 15, idea: { idea: "bottom", text } })).blocks;
      expect([b.skill, b.how, b.spec.type, b.title]).toEqual(["cross", { id: "cross-bottom-turn" }, "cross-bottom", "10 crosses where the bottom turns first"]);
      expect(b.why.endsWith(text)).toBe(true);
      const plain = makePlan(input(rs, { minutes: 15, idea: null })).blocks;
      expect([plain[0].spec.type, plain[0].how?.id]).toEqual(["cross", "cross-stops"]);
      expect(after.map((x) => x.spec)).toEqual(plain.slice(1).map((x) => x.spec));
      // another subject has nothing to do with it
      const pair = rows({ seed: 3, solves: 300, days: 30, plants: { firstPairMs: 1200 } });
      expect(makePlan(input(pair, { minutes: 15, idea: { idea: "bottom", text } })).blocks[0].spec.type).toBe("cross-pair");
    },
    SLOW
  );
  test(
    "a few OLLs seen late: those, from every side; what tells them stands with it",
    () => {
      const names = ["OLL 33", "OLL 45", "OLL 27", "OLL 21"];
      const rs = rows({ seed: 3, solves: 400, plants: { cases: Object.fromEntries(names.map((n) => [`oll:${n}`, { ms: 1800, see: true }])) } });
      const f = findingsOf(rs, 12).find((x) => x.id === "cases:oll")!;
      expect(f.how).toMatchObject({ id: "oll-see", kind: "oll" });
      expect(names).toContain(f.how!.name!);
      expect(f.skill).toBe("recog:oll");
      expect(draftBlock("recog:oll", { rows: rs, level: 12, history: [] }).spec).toMatchObject({ type: "recog", kind: "oll" });
    },
    SLOW
  );
  test(
    "no habit stands out, or only some algorithms are slow: F2Ls to a beat, and it says that this is a default; never faster F2Ls",
    () => {
      const slow = { "pll:T": { ms: 1400 }, "pll:Ga": { ms: 1400 }, "oll:OLL 33": { ms: 1400 } };
      for (const plants of [{}, { cases: slow }])
        for (const seed of [1, 2, 3, 4, 5, 6]) {
          const rs = rows({ seed, plants });
          const all = subjectsOf(input(rs));
          expect(all.map((s) => s.skill)).not.toContain("slots:all");
          expect(all.some((s) => s.skill.startsWith("drill:"))).toBe(false);
          const five = makePlan(input(rs)).blocks.filter((b) => b.skill.startsWith("drill:"));
          expect(five.length).toBeLessThanOrEqual(1);
          for (const b of five) expect(b.minutes).toBe(5);
          const { blocks } = makePlan(input(rs, { minutes: 15 }));
          if (all[0].proven) continue;
          expect(blocks[0]).toMatchObject({ skill: "lookahead", spec: { type: "lookahead" } });
          expect(blocks[0].why).toStartWith("No single habit costs you much time.");
          expect(blocks[1].spec).toMatchObject({ mark: "f2l_stops" });
        }
    },
    SLOW
  );
  test(
    "OLL and PLL both seen a little late, in every case: that is the subject, whatever the history",
    () => {
      const late = Object.fromEntries(Object.entries(seenLate).map(([k, v]) => [k, { ...v, ms: 450 }]));
      const skills = [1, 2, 3, 4, 5, 6].map((seed) => makePlan(input(rows({ seed, plants: { cases: late } }))).blocks[0].skill);
      expect(skills.filter((s) => s.startsWith("recog:") || s === "ll-flow").length).toBeGreaterThanOrEqual(5);
    },
    SLOW
  );
  test(
    "no first mark is at or easier than the average named beside it",
    () => {
      const num = (s: string, re: RegExp) => Number(s.match(re)?.[1]);
      const all: [HistoryOptions["plants"], RegExp, RegExp, RegExp | null][] = [
        [{ firstPairMs: 1200 }, /You wait ([\d.]+) s/, /first pair within ([\d.]+) s/i, /within ([\d.]+) s/],
        [{ cases: seenLate }, /need ([\d.]+) s/, /(?:within|stop over) ([\d.]+) s/, null],
        [{ cases: lateOnly("oll") }, /need ([\d.]+) s/, /stop over ([\d.]+) s/, null],
        [{ cases: lateOnly("pll") }, /need ([\d.]+) s/, /begun within ([\d.]+) s/, null],
        [{ crossPauseMs: 900 }, /for ([\d.]+) s/, /stop over ([\d.]+) s/, /At most ([\d.]+) s/],
        [{ detours: true }, /takes (\d+) turns/, /At most (\d+) turns/, /F2L in (\d+) turns/],
      ];
      for (const [plants, now, drill, after] of all)
        for (const seed of [3, 7]) {
          const { blocks } = makePlan(input(rows({ seed, plants }), { minutes: 15 }));
          const avg = num(blocks[0].why, now);
          expect(avg).toBeGreaterThan(0);
          expect(num(blocks[0].goal, drill)).toBeLessThan(avg);
          if (after) expect(num(blocks[1].goal, after)).toBeLessThan(avg);
        }
      // a fifth of the way; always under it, also for somebody who is there
      expect([firstMark(1800, 500), firstMark(1000, 900), firstMark(700, 900), firstMark(1340, 1300)]).toEqual([1500, 900, 600, 1200]);
    },
    SLOW
  );
  test(
    "slow tries in the exercise do not make the first mark of the last layer easier than the average of the solves",
    () => {
      const rs = rows({ seed: 3, plants: { cases: seenLate } });
      const at = (skill: "recog:pll" | "ll-flow", ms: number) => {
        const tries = Array.from({ length: 12 }, (_, i) => ({ endedAt: i + 1, type: skill === "ll-flow" ? "ll-flow" : "ll-see", slot: "pll", passed: true, recognitionMs: ms, flow: { waitMs: ms }, timeMs: 1, moveCount: 1 })) as unknown as PlanInput["attempts"];
        return (draftBlock(skill, { rows: rs, level: 12, history: [], attempts: ms ? tries : [] }).spec as { maxMs: number }).maxMs;
      };
      expect(at("recog:pll", 4000)).toBe(at("recog:pll", 0));
      for (const skill of ["recog:pll", "ll-flow"] as const) expect(at(skill, 700)).toBeLessThan(at(skill, 0));
      // on the cube it is the same wait as in a solve: from what the drill showed, up to a limit
      expect([at("ll-flow", 1700), at("ll-flow", 4000)]).toEqual([1700, 2500]);
    },
    SLOW
  );
  test(
    "PLLs seen late in solves: from pictures, until those are fast enough; then what is left is the change from the OLL",
    () => {
      const rs = rows({ seed: 3, plants: { cases: lateOnly("pll") } });
      const attempt = (over: object) => ({ endedAt: 2000, type: "ll-see", face: "D", targetLength: 5, timeMs: 2000, moveCount: 6, isDNF: false, moves: [], passed: true, ...over }) as unknown as CoachAttempt;
      const seen = (ms: number, right = 12, n = 12) => Array.from({ length: n }, (_, i) => attempt({ id: `s${i}`, type: "ll-see", slot: "pll", face: "D", recognitionMs: ms, passed: i < right }));
      const planned = (attempts: PlanInput["attempts"]) => makePlan(input(rs, { attempts })).blocks[0];
      for (const tries of [[], seen(1500), seen(400, 6), seen(400, 11, 11)]) expect(planned(tries).skill).toBe("recog:pll");
      const b = planned(seen(400));
      expect(b).toMatchObject({ skill: "ll-flow:pll", spec: { type: "ll-flow", into: "pll" } });
      expect(b.why).toContain("From a picture you need 0.4 s");
      const maxMs = (b.spec as { maxMs: number }).maxMs;
      const t = { ollTurns: 7, pllTurns: 20, oll: "OLL 27", pll: "T" };
      const go = (waitMs: number, over = {}) => attempt({ type: "ll-flow-pll", slot: "pll", face: "D", pllFlow: { ...t, waitMs }, endedAt: b.startedAt ?? 1, ...over });
      const block = { ...b, startedAt: 1 } as StoredBlock;
      expect(countBlock(block, { attempts: [go(maxMs), go(maxMs + 1), go(100, { type: "ll-flow" })], solves: [], drill: () => [] })).toEqual({ done: 2, passed: 1 });
    },
    SLOW
  );
  test("an algorithm alone: a slow one before each fast one; only those count, and the first three set the mark", () => {
    const d = draftBlock("drill:pll:T", { rows: [], level: 12, history: [] });
    expect(d).toMatchObject({ title: "T perm, 10 slow and 10 fast", target: 10, need: 6, minutes: 5, goal: "Faster than your first 3 fast ones and without a mistake, in 6 of the 10 fast ones" });
    const inTurn = (fast: number[], wrong = -1) => fast.flatMap((ms, i) => [{ ms: 6000, wrong: i === 0 }, { ms, wrong: i === wrong }]);
    const tries = inTurn([2400, 2200, 3000, 2300], 2);
    expect(tuned(d, tries.slice(0, 6))).toBeNull();
    const t = tuned(d, tries)!;
    expect(t.goal).toBe("Your first 3 fast ones: 2.3 s. Now under 2.2 s without a mistake, in 6 of the 10 fast ones");
    const b = { ...d, ...t, id: "b", skill: "drill:pll:T", part: null, why: "", startedAt: 1, done: 0, passed: 0 } as StoredBlock;
    expect(tuned(b, tries)).toBeNull();
    expect(countBlock(b, { attempts: [], solves: [], drill: () => [...tries, ...inTurn([2300, 2100])] })).toEqual({ done: 6, passed: 4 });
    // the next day goes on from there
    const next = draftBlock("drill:pll:T", { rows: [], level: 12, history: [{ day: "2026-12-20", minutes: 30, level: 12, blocks: [{ ...b, done: 10, passed: 7 }] }] });
    expect(next.spec).toEqual({ type: "drill", kind: "pll", name: "T", maxMs: 2100, alternate: true });
  });
  test(
    "a mark everybody passes is none: one step harder; few solves to go by: half as much again as the goal",
    () => {
      const rs = rows({ seed: 3, solves: 300, days: 30, plants: { pairWaitMs: 450 } });
      const quick = rs.map((r) => ({ ...r, pairs: r.pairs.map((p) => ({ ...p, look: Math.min(p.look, 150) })) }));
      const solvesOf = (over: Partial<PlanInput>) => makePlan({ ...input(rs, { minutes: 15 }), ...over }).blocks[1].spec;
      const there = solvesOf({ rows: quick });
      expect(there).toMatchObject({ mark: "f2l_stops" });
      if (there.type !== "solves") throw new Error();
      expect(there.maxMs).toBeLessThanOrEqual(400);
      expect(quick.slice(0, 50).filter((r) => solveTry(there, r).pass).length).toBeLessThan(45);
      // the target is a stop of 0.6 s: 0.3 s over the allowance
      expect(solvesOf({ rows: rs.slice(0, 5) })).toMatchObject({ mark: "f2l_stops", maxMs: 500 });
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
    "the mark: on after a passed day, back after a poor one, else the same",
    () => {
      const rs = rows({ seed: 7, plants });
      const p = makePlan(input(rs, { minutes: 15 }));
      const markOf = (x: StoredPlan) => (x.blocks[1].spec as { maxMs: number }).maxMs;
      const next = (history: StoredPlan[]) => markOf(makePlan(input(rs, { minutes: 15, history })));
      expect(next([played(p, "2026-12-24", 12)])).toBeLessThan(markOf(p));
      expect(next([played(p, "2026-12-24", 12), played(p, "2026-12-25", 11)])).toBeLessThan(markOf(p));
      expect(next([played(p, "2026-12-25", 1)])).toBeGreaterThan(markOf(p));
      expect(next([played(p, "2026-12-25", 4)])).toBe(markOf(p));
      // solves with this mark from before it had a drill of its own go on counting
      const old = played(p, "2026-12-25", 9);
      const before = { ...old, blocks: [{ ...old.blocks[1], skill: "first-pair" as const, passed: 1 }] };
      expect(next([before])).toBeGreaterThan(markOf(p));
      expect(makePlan(input(rs, { history: [before] })).blocks[0].spec).toEqual(p.blocks[0].spec);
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
      const long = (history: StoredPlan[]) => makePlan(input(rs, { minutes: 45, history })).blocks[2].skill;
      const second = long([]);
      expect(long([played(makePlan(input(rs, { minutes: 45 })), "2026-12-25", 8)])).not.toBe(second);
      const other = { ...p, blocks: p.blocks.map((b, i) => (i === 0 ? { ...b, skill: all[1].skill } : b)) };
      // begun yesterday: in its first week it stays down to 40 %
      const stays = all[1].reachMs >= all[0].reachMs * 0.4;
      expect(makePlan(input(rs, { history: [played(other, "2026-12-25", 8)] })).blocks[0].skill).toBe(stays ? all[1].skill : all[0].skill);
    },
    SLOW
  );
  test(
    "two weeks of one weakness, then a week of another, however large it still is",
    () => {
      const rs = rows({ seed: 3, solves: 300, days: 30, plants: { pairWaitMs: 450 } });
      const history: StoredPlan[] = [];
      const focus = Array.from({ length: 30 }, (_, i) => {
        const day = new Date(Date.UTC(2026, 10, 28 + i)).toISOString().slice(0, 10);
        const p = makePlan(input(rs, { day, history }));
        history.push(played(p, day, 5));
        return p.blocks[0].skill;
      });
      const first = focus[0];
      expect(focus.slice(0, 14)).toEqual(Array(14).fill(first));
      expect(focus.slice(14, 21)).not.toContain(first);
      expect(focus.slice(21, 30)).toEqual(Array(9).fill(first));
    },
    SLOW
  );
  test(
    "solves without a mistake: one more than usual, not 6 in 10 when hardly any of yours is",
    () => {
      const rs = rows({ seed: 7, plants });
      const usual = (each: number) => rs.map((r, i) => ({ ...r, parts: { ...r.parts, mistakes: i % each ? 600 : 0 } }));
      const need = (each: number) => draftBlock("clean", { rows: usual(each), level: 12, history: [] }, true).need;
      expect([need(10), need(4), need(1)]).toEqual([2, 4, 8]);
      expect(draftBlock("clean", { rows: [], level: 12, history: [] }, true).need).toBe(8);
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
      expect(q.blocks.map((b) => b.skill).slice(0, 2)).toEqual(["first-pair", "solves:first_pair"]);
      expect(new Set(q.blocks.map((b) => b.id)).size).toBe(3);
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
  test("cross and two pairs: both waits, an old record without a second pair does not pass", () => {
    const d = draftBlock("two-pairs", { rows: [], level: 12, history: [] });
    expect(d.spec).toMatchObject({ type: "cross-pairs", level: 2, maxPauseMs: 500 });
    const b = block({ target: 9, spec: { type: "cross-pairs", level: 2, bottom: "U", maxPauseMs: 500, maxWaitMs: 900, maxSecondWaitMs: 700 } });
    const firstPair = { crossTurns: 2, crossMoves: 2, crossMs: 300, slots: ["FR"], startTurn: 2, waitMs: 400 };
    const pairs = (second: number | null, over: Partial<CoachAttempt> = {}) => attempt({ type: "cross-pairs", targetLength: 2, longestPauseMs: 300, firstPair, secondPair: { firstTurns: 9, slots: ["FL"], startTurn: 9, waitMs: second }, ...over });
    const attempts = [pairs(600), pairs(null), pairs(1200), pairs(600, { firstPair: { ...firstPair, waitMs: 1500 } }), pairs(600, { secondPair: undefined }), pairs(600, { type: "cross-pair" }), pairs(600, { targetLength: 3 })];
    expect(countBlock(b, { attempts, solves: [] })).toEqual({ done: 5, passed: 2 });
  });
  test("crosses are judged against the shortest way, and following a piece by its answer", () => {
    const d = draftBlock("cross", { rows: [], level: 12, history: [] });
    expect(d.spec.type === "cross" && d.spec.maxMoves - d.spec.level).toBe(1);
    expect(d.goal).toContain("at most one turn more than the shortest way");
    for (const [skill, type] of [["first-corner", "cross-corner"], ["first-edge", "cross-edge"]] as const) {
      const b = draftBlock(skill, { rows: [], level: 12, history: [] });
      expect(b.spec).toEqual({ type, level: 3, bottom: b.spec.type === type ? b.spec.bottom : "" });
      const spec = { type, level: 3, bottom: "U" };
      const said = (passed: boolean, over: Partial<CoachAttempt> = {}) => attempt({ type, targetLength: 3, trainMode: "plan", passed, longestPauseMs: 5000, moveCount: 9, ...over });
      const attempts = [said(true), said(false), said(true, { retry: true }), said(true, { hintUsed: true }), said(true, { targetLength: 5 }), said(true, { type: "cross" })];
      expect(countBlock(block({ target: 9, spec }), { attempts, solves: [] })).toEqual({ done: 3, passed: 1 });
    }
  });
  test("a cross with an idea missing: that is practised first, judged by its own exercise", () => {
    const idea = { idea: "along" as const, text: "One turn for two edges: you found it in 3 of the last 12 crosses that need it." };
    const [stops, turns, undo] = (["cross-stops", "cross-moves", "cross-undo"] as const).map((id) => atStep({ id }, "beat", undefined, idea).id);
    expect([stops, turns, undo]).toEqual(["cross-along", "cross-along", "cross-undo"]);
    expect([atStep({ id: "cross-moves" }).id, atStep({ id: "cross-moves" }, "beat", undefined, { ...idea, idea: "bottom" }).id]).toEqual(["cross-moves", "cross-bottom-turn"]);
    for (const [id, type] of [["cross-along", "cross-along"], ["cross-bottom-turn", "cross-bottom"]] as const) {
      const d = draftBlock("cross", { rows: [], level: 12, history: [] }, true, { id });
      expect(d.spec).toMatchObject({ type, level: 6 });
      expect([d.target, d.need, d.goal]).toEqual([15, 9, "The fewest turns, or one more with the idea in it, in 9 of 15"]);
      // of 6 or 7 turns, by the exercise's own judgement and not by the stops; the same cross again and all crosses are something else
      const said = (passed: boolean, over: Partial<CoachAttempt> = {}) => attempt({ type, targetLength: 6, trainMode: "plan", passed, longestPauseMs: 5000, moveCount: 7, ...over });
      const attempts = [said(true), said(true, { targetLength: 7 }), said(false), said(true, { retry: true }), said(true, { hintUsed: true }), said(true, { type: "cross" })];
      expect(countBlock(block({ target: 9, spec: { ...d.spec, bottom: "U" } as StoredBlock["spec"] }), { attempts, solves: [] })).toEqual({ done: 4, passed: 2 });
    }
    // and back at all crosses the marks go on where they were
    const before = block({ startedAt: 1, done: 3, passed: 3, spec: { type: "cross", level: 6, bottom: "U", maxPauseMs: 600, maxMoves: 7 } });
    const after = block({ startedAt: 1, done: 3, passed: 3, spec: { type: "cross-along", level: 6, bottom: "U" } });
    const day = (d: string, b: StoredBlock): StoredPlan => ({ day: d, minutes: 30, level: 12, blocks: [b] });
    expect(draftBlock("cross", { rows: [], level: 12, history: [day("2026-01-02", after), day("2026-01-01", before)] })).toMatchObject(draftBlock("cross", { rows: [], level: 12, history: [day("2026-01-01", before)] }));
  });
  test("the first pair is practised at the step the cross trainer is at", () => {
    const pairs = draftBlock("first-pair", { rows: [], level: 12, history: [] });
    expect(pairs.spec.type).toBe("cross-pair");
    // where the solver is, the trainer's own rule says (crossTraining/climbNow.test)
    const at = (type: "cross-corner" | "cross-edge" | "cross-pair", length: number | null) => draftBlock("first-pair", { rows: [], level: 12, history: [], climb: { type, length } });
    expect(at("cross-corner", 3).spec).toMatchObject({ type: "cross-corner", level: 3 });
    expect(at("cross-edge", 5).spec).toMatchObject({ type: "cross-edge", level: 5 });
    // mixed in the trainer; a block has one length
    expect(at("cross-edge", null).spec).toMatchObject({ type: "cross-edge", level: 6 });
    expect(at("cross-pair", 3).spec).toMatchObject({ type: "cross-pair", level: 4 });
  });
  test("cross and first pair: as the trainer judges it, each attempt once", () => {
    const b = block({ target: 9, spec: { type: "cross-pair", level: 3, bottom: "U", maxPauseMs: 500, maxWaitMs: 900 } });
    const pair = (waitMs: number | null, over: Partial<CoachAttempt> = {}) => attempt({ type: "cross-pair", targetLength: 3, longestPauseMs: 300, firstPair: { crossTurns: 4, crossMoves: 4, crossMs: 900, slots: ["FR"], startTurn: 4, waitMs }, ...over });
    const count = (...attempts: CoachAttempt[]) => {
      const c = countBlock(b, { attempts, solves: [] });
      return [c.done, c.passed];
    };
    expect(count(pair(900), pair(901), pair(500, { longestPauseMs: 501 }), pair(500, { hintUsed: true }))).toEqual([4, 1]);
    // an xcross: more than was asked for
    expect(count(pair(null, { longestPauseMs: 800 }))).toEqual([1, 1]);
    // given up: a miss
    expect(count(pair(null, { isDNF: true, firstPair: undefined }))).toEqual([1, 0]);
    // the same case again, another length, the cross alone: not of this block; nor is it of a block of crosses
    expect(count(pair(500, { retry: true }), pair(500, { targetLength: 4 }), attempt({ targetLength: 3 }))).toEqual([0, 0]);
    expect(countBlock(block({ spec: { type: "cross", level: 3, bottom: "U", maxPauseMs: 400, maxMoves: 8 } }), { attempts: [pair(500)], solves: [] }).done).toBe(0);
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
  test("the exercises that ask which case it is, and those from the last pair on", () => {
    const see = (over: object) => attempt({ type: "ll-see", slot: "oll", face: "D", recognitionMs: 900, passed: true, ...over });
    const recog = block({ spec: { type: "recog", kind: "oll", bottom: "U", maxMs: 1000 } });
    // whatever colour is down; too late, the wrong algorithm, two of them, the other set, once more
    expect(countBlock(recog, { attempts: [see({}), see({ recognitionMs: 1300 }), see({ passed: false }), see({ slot: "pll" }), see({ retry: true })], solves: [] })).toEqual({ done: 3, passed: 1 });
    const flow = (over: object) => attempt({ type: "ll-flow", flow: { pairTurns: 4, ollTurns: 11, oll: "OLL 27", edges: "all", waitMs: 600, ...over } });
    expect(countBlock(block({ target: 9, spec: { type: "ll-flow", maxMs: 800 } }), { attempts: [flow({}), flow({ waitMs: 900 }), flow({ oll: null, waitMs: null }), see({})], solves: [] })).toEqual({ done: 3, passed: 2 });
  });
  test("F2L, recognition, drills, solves", () => {
    const f2l = attempt({ type: "f2l", targetLength: 0, slots: ["BL", "BR"], timeMs: 4000 });
    expect(countBlock(block({ spec: { type: "f2l", slots: ["BR", "BL"], bottom: "U", mark: "time", max: 4500 } }), { attempts: [f2l], solves: [] })).toEqual({ done: 1, passed: 1 });
    // the lookahead drill judges itself; its tries are not the F2L trainer's, nor the other way round
    const drilled = [true, false].map((passed) => attempt({ type: "lookahead", face: "D", slots: ["FR", "FL", "BR", "BL"], passed }));
    const whole = attempt({ type: "f2l", slots: ["FR", "FL", "BR", "BL"] });
    expect(countBlock(block({ spec: { type: "lookahead" } }), { attempts: [...drilled, whole], solves: [] })).toEqual({ done: 2, passed: 1 });
    // each step of it counts for its own block
    const steps = [attempt({ type: "lookahead", step: "find", passed: true }), attempt({ type: "lookahead", step: "two", passed: true })];
    expect(countBlock(block({ spec: { type: "lookahead", step: "find" } }), { attempts: [...drilled, ...steps], solves: [] })).toEqual({ done: 1, passed: 1 });
    expect(countBlock(block({ spec: { type: "lookahead" } }), { attempts: [...drilled, ...steps], solves: [] })).toEqual({ done: 2, passed: 1 });
    expect(countBlock(block({ spec: { type: "f2l", slots: ["FR", "FL", "BR", "BL"], bottom: "U", mark: "time", max: 4500 } }), { attempts: [...drilled, whole], solves: [] })).toEqual({ done: 1, passed: 1 });
    const see = [900, 1300].map((recognitionMs) => attempt({ type: "pll", virtual: true, recognitionMs }));
    expect(countBlock(block({ spec: { type: "recog", kind: "pll", bottom: "U", maxMs: 1000 } }), { attempts: see, solves: [] })).toEqual({ done: 2, passed: 1 });
    const drill = () => [{ ms: 1000, wrong: false }, { ms: 1000, wrong: true }, { ms: 2000, wrong: false }];
    expect(countBlock(block({ spec: { type: "drill", kind: "pll", name: "Ga", maxMs: 1500 } }), { attempts: [], solves: [], drill })).toEqual({ done: 3, passed: 1 });
    // no stop inside any pair, however long the waits before them; an old row that does not say so takes no place
    const pairs = (...stop: (number | undefined)[]) => ({ pairs: stop.map((s) => ({ moves: 7, look: 3000, ...(s !== undefined && { stop: s }) })) }) as unknown as CoachRow;
    const inside = block({ spec: { type: "solves", mark: "f2l_inside", maxMs: 0 } });
    expect(countBlock(inside, { attempts: [], solves: [pairs(0, 0, 0, 0), pairs(0, 900, 0, 0), pairs(undefined)].map((row, i) => ({ at: 1500 + i, row })) })).toEqual({ done: 2, passed: 1 });
    const turns = block({ spec: { type: "solves", mark: "f2l_turns", maxMs: 28 } });
    expect(countBlock(turns, { attempts: [], solves: [{ at: 1500, row: pairs(0, 0, 0, 0) }, { at: 1501, row: pairs(0, 0, 0, 0, 0) }] })).toEqual({ done: 2, passed: 1 });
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
      const three = (skill: "first-pair" | "recog:oll") => [0, 1, 2].map((d): StoredPlan => ({ ...plan(skill), day: dayOf(since + d * 86_400_000) }));
      const [a, b] = practised([...three("first-pair"), ...three("recog:oll")], rs);
      expect(a.verdict).toBe("faster");
      expect(a.change!.diff).toBeLessThan(-400);
      expect(a.nAfter).toBeGreaterThan(50);
      expect(b.verdict).toBe("noise");
      expect(practised(three("first-pair"), rs.filter((r) => r.at < since))[0].verdict).toBe("wait");
      const w = weekOf(rs, [], rs[0].at);
      expect(w.solves).toBeGreaterThan(20);
      expect(w.better.map((p) => p.id)).toContain("f2l_wait");
      expect(w.worse).toEqual([]);
      expect(weekOf(rs.slice(0, 10), [], rs[0].at).total).toBeNull();
      // only this week's solves read: the total still comes from all the times, the parts have to wait
      const few = weekOf(rs.slice(0, w.solves), [], rs[0].at, rs);
      expect([few.solves, few.earlier, few.total]).toEqual([w.solves, w.earlier, w.total]);
      expect(few.better).toEqual([]);
    },
    SLOW
  );
});

test("what a check-up is sure of decides between two exercises", () => {
  const i = input(rows({ seed: 1 }));
  const bare = { ...i, findings: [] };
  const f2l = (f2l: "see" | "turn" | null) => subjectsOf({ ...bare, says: { f2l, look: null, why: "Because." } }).find((s) => s.stage === "f2l");
  expect([f2l(null)?.skill, f2l("see")?.skill, f2l("turn")?.skill]).toEqual(["lookahead", "lookahead", "slots:all"]);
  // slow turning in the solves alone is no reason to turn faster
  expect(subjectsOf({ ...i, findings: [{ id: "f2l-speed", title: "Slow.", effectMs: 900, part: "f2l_turn", skill: null, how: { id: "f2l-grip" } } as unknown as Finding] }).some((s) => s.skill === "slots:all")).toBe(false);
  expect(subjectsOf({ ...i, findings: [{ id: "f2l-speed", title: "Slow.", effectMs: 900, part: "f2l_turn", skill: null, how: { id: "f2l-grip" } } as unknown as Finding] }).find((s) => s.stage === "f2l")).toMatchObject({ skill: "lookahead", proven: false, why: expect.stringContaining("Slow. Most often that is a search") });
  // stops in a few cases: the dearest one is small, the day is about whole pairs
  const inCases = { ...i, findings: [{ id: "inside:cases", title: "In some.", effectMs: 900, part: "f2l_wait", skill: "drill:f2l:F2L 4", how: { id: "pair-stop", kind: "f2l", name: "F2L 4" } } as unknown as Finding] };
  expect(subjectsOf(inCases)[0]).toMatchObject({ skill: "slots:moves", why: "In some.", how: { id: "pair-stop" } });
  expect(smallOf(inCases).map((s) => s.skill)).toContain("drill:f2l:F2L 4");
  expect([markFor("slots:moves"), markFor("slots:moves", "beat", { id: "pair-end" })]).toEqual(["f2l_turns", "f2l_stops"]);
  expect(f2l("turn")?.why).toBe("Your last check-up says it: Because.");
  // slow turns and pauses, both in the solves: the hands were measured alone
  const slow = { id: "f2l-speed", title: "Slow.", effectMs: 900, part: "f2l_turn", skill: "slots:all", how: { id: "f2l-speed" } } as unknown as Finding;
  const both = { ...i, findings: [slow] };
  const skill = (says: "see" | "turn") => subjectsOf({ ...both, says: { f2l: says, look: null, why: "" } }).find((s) => s.stage === "f2l")?.skill;
  expect([skill("see"), skill("turn")]).toEqual(["lookahead", "slots:all"]);
  const late = { id: "part:oll_recog", title: "Late.", effectMs: 900, part: "oll_recog", skill: "ll-flow", how: { id: "oll-before" } } as unknown as Finding;
  const oll = (look: "unknown" | "late") => subjectsOf({ ...i, findings: [late], says: { f2l: null, look, why: "" } }).find((s) => s.stage === "oll")?.skill;
  expect([oll("unknown"), oll("late")]).toEqual(["recog:oll", "ll-flow"]);
}, SLOW);

test("what a check-up named counts for more in the plan, and changes nothing else", () => {
  const i = input(rows({ seed: 1 }));
  const plain = subjectsOf(i);
  const with_ = subjectsOf({ ...i, limit: "last" });
  expect(subjectsOf({ ...i, limit: null })).toEqual(plain);
  expect(with_.length).toBe(plain.length);
  for (const s of with_) {
    const was = plain.find((p) => p.skill === s.skill)!;
    expect(s.reachMs / was.reachMs).toBeCloseTo(s.part === "auf" || s.part.endsWith("_recog") ? 1.25 : 1, 5);
  }
}, SLOW);
