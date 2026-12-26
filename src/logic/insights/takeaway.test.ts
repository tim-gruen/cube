import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import type { SolveRecord } from "../../types/solve";
import { buildBaselines } from "./baselines";
import { computeFacts } from "./facts";
import { caseWord, costsOf, MIN_COST_MS, takeawayOf } from "./takeaway";
import type { Baselines, SolveFacts, UnitFacts } from "./types";

const read = (name: string) => JSON.parse(readFileSync(join(import.meta.dir, "__fixtures__", name), "utf8"));
const solves = read("solves.json") as Record<string, SolveRecord>;
const allFacts = read("facts.json") as SolveFacts[];
const factsOf = (r: SolveRecord) => computeFacts(r)!;
const base = (f: SolveFacts) => buildBaselines(f.population, allFacts.filter((x) => x.endedAt < f.endedAt));
const of = (k: string) => {
  const rec = solves[k];
  const facts = factsOf(rec);
  return takeawayOf({ rec, facts, baselines: base(facts), level: 12 })!;
};

const unit = (id: string, x: Partial<UnitFacts> = {}): UnitFacts => ({
  id,
  group: id.startsWith("f2l") ? "f2l" : id,
  reached: true,
  startMove: 0,
  endMove: 0,
  rawMoves: 8,
  moves: 8,
  totalMs: 1500,
  gapMs: 300,
  lookMs: 0,
  pauseMs: 0,
  turnMs: 1500,
  mistakeMs: 0,
  aufMs: 0,
  ...x,
});
const smooth = (over: Partial<Record<string, Partial<UnitFacts>>> = {}): SolveFacts =>
  ({
    v: 5,
    id: "x",
    endedAt: 100,
    timeMs: 12000,
    population: "p",
    isDNF: false,
    units: ["cross", "f2l-1", "f2l-2", "f2l-3", "f2l-4", "oll", "pll"].map((id) => unit(id, over[id])),
    budget: { turningMs: 0, mistakesMs: 0, idle: {} },
    mistakes: [],
  }) as unknown as SolveFacts;

describe("costsOf", () => {
  it("a solve without waits or mistakes costs nothing", () => expect(costsOf(smooth(), null, 12)).toEqual([]));

  it("measures a wait against the level, not against the user's usual", () => {
    // 1.1 s before pair 2, in every earlier solve too: the usual hides it, the target does not
    const f = smooth({ "f2l-2": { gapMs: 1100, lookMs: 800 } });
    const b = buildBaselines("p", Array.from({ length: 12 }, (_, i) => ({ ...f, endedAt: i })));
    expect(costsOf(f, b, 12)).toEqual([{ id: "pair_gap", ms: 650, unit: "f2l-2" }]);
    expect(costsOf(f, b, 20)[0].ms).toBe(300);
  });

  it("adds the waits between pairs together and names the longest", () => {
    const f = smooth({ "f2l-2": { gapMs: 850, lookMs: 550 }, "f2l-4": { gapMs: 1050, lookMs: 750 } });
    expect(costsOf(f, null, 12)[0]).toEqual({ id: "pair_gap", ms: 1000, unit: "f2l-4" });
  });

  it("the first pair after the cross is its own topic, also after an xcross", () => {
    const f = smooth({ "f2l-1": { startMove: null, endMove: null, xcross: true, lookMs: 0 }, "f2l-2": { gapMs: 1200, lookMs: 900 } });
    expect(costsOf(f, null, 12)[0]).toMatchObject({ id: "first_pair", unit: "f2l-2", ms: 700 });
  });

  it("an OLL / PLL is slow only against the same case, and only with three of them", () => {
    const y = { case: { kind: "pll", name: "Y", done: true }, totalMs: 3600, turnMs: 3600 };
    const slow = smooth({ pll: y });
    const quickOthers = Array.from({ length: 12 }, (_, i) => ({ ...smooth({ pll: { case: { kind: "pll", name: "T", done: true }, totalMs: 2000, turnMs: 2000 } }), endedAt: i }));
    expect(costsOf(slow, buildBaselines("p", quickOthers), 12)).toEqual([]);
    const own = Array.from({ length: 3 }, (_, i) => ({ ...smooth({ pll: { ...y, totalMs: 2600, turnMs: 2600 } }), endedAt: 50 + i }));
    expect(costsOf(slow, buildBaselines("p", [...quickOthers, ...own]), 12)[0]).toMatchObject({ id: "pll_turn", ms: 1000 });
  });
});

describe("takeawayOf", () => {
  it("says what cost the most on real solves", () => {
    expect(of("s2").what).toBe("You waited 1.5 s between the cross and the first pair.");
    expect(of("s2").next).toContain("choose the first pair too");
    // faster than usual: that first, the cost after it
    expect(of("s13").what).toBe("0.7 s faster than usual.");
    expect(of("s13").next).toContain("You waited 3.6 s before three pairs, longest before the second pair.");
    expect(of("s7").what).toBe("A pair went into the wrong slot. That cost 0.9 s.");
  });

  it("the span is the wait it talks about", () => {
    const t = of("s2");
    const m = solves.s2.moves;
    expect(t.span).toMatchObject({ wait: true });
    expect(m[t.span!.toMove].relativeMs - m[t.span!.fromMove].relativeMs).toBe(t.span!.toMs - t.span!.fromMs);
  });

  it("works on the very first solve, without a history", () => {
    const rec = solves.s2;
    expect(takeawayOf({ rec, facts: factsOf(rec), baselines: null, level: 12 })?.id).toBe("first_pair");
  });

  it("a clean solve gets no invented tip", () => {
    const rec = { ...solves.s2 };
    const f = smooth();
    const t = takeawayOf({ rec, facts: f, baselines: null, level: 12 })!;
    expect(t.id).toBe("clean");
    expect(t.next).toBeNull();
    expect(t.what).toBe("No long wait and no slip.");
  });

  it("a stop inside an algorithm is said, without a history of the case", () => {
    for (const id of ["oll", "pll"] as const) {
      const u = factsOf(solves.s2).units.find((x) => x.id === id)!;
      const at = u.startMove! + (u.auf?.turns ?? 0) + 4;
      // everything else fast enough to say nothing, then two seconds in the middle
      const stopped = (() => {
        let late = 0;
        const moves = solves.s2.moves.map((m, i) => ({ ...m, relativeMs: i * 150 + (late += i === at ? 2000 : 0) }));
        return { ...solves.s2, moves, timeMs: moves.at(-1)!.relativeMs, cfop: undefined as unknown as SolveRecord["cfop"] };
      })();
      const cfop = solves.s2.cfop!.map((b) => ({ ...b }));
      const rec = { ...stopped, cfop } as SolveRecord;
      const facts = computeFacts(rec)!;
      const t = takeawayOf({ rec, facts, baselines: null, level: 12 })!;
      expect(t.id).toBe(`${id}_stop`);
      expect(t.what).toMatch(/^You stopped for 2\.[12] s in the middle of /);
      expect(t.span).toMatchObject({ toMove: at });
    }
  });

  it("a best time says so first and still names the largest cost", () => {
    const rec = solves.s2;
    const f = factsOf(rec);
    const b = { ...base(f), n: 12, total: { median: 17000, mad: 500, n: 12 }, bestTimeMs: f.timeMs + 420 } as Baselines;
    const t = takeawayOf({ rec, facts: f, baselines: b, level: 12 })!;
    expect(t.best).toBe(true);
    expect(t.what).toBe("Your best so far, by 0.42 s.");
    expect(t.next).toContain("You waited 1.5 s");
  });

  describe("against a far goal", () => {
    const rec = solves.s2;
    const f = factsOf(rec);
    const pop = { population: f.population };
    const b = (usual: number) => ({ ...base(f), n: 12, total: { median: usual, mad: 500, n: 12 }, bestTimeMs: 1 }) as Baselines;
    const wait = (over: Partial<Record<string, Partial<UnitFacts>>>) => Array.from({ length: 8 }, (_, i) => ({ ...smooth(over), ...pop, endedAt: f.endedAt - 1000 - i }));

    it("a solve clearly faster than usual says so before what is left to gain", () => {
      const t = takeawayOf({ rec, facts: f, baselines: b(f.timeMs + 900), level: 12 })!;
      expect(t.what).toBe("0.9 s faster than usual.");
      expect(t.next).toContain("You waited 1.5 s");
      expect(takeawayOf({ rec, facts: f, baselines: b(f.timeMs + 300), level: 12 })!.what).toContain("You waited");
    });
    it("a wait shorter than usual says by how much", () => {
      const earlier = wait({ "f2l-1": { gapMs: 2100, lookMs: 1800 } });
      expect(takeawayOf({ rec, facts: f, baselines: null, level: 12, earlier, about: ["first_pair"] })!.next).toMatch(/^That is 0\.\d s less than usual\. /);
    });
    it("an unusual loss comes before a slightly larger one that is there every time", () => {
      const now = { ...smooth({ "f2l-1": { gapMs: 1900, lookMs: 1600 }, oll: { gapMs: 1700, lookMs: 1400 } }), ...pop, endedAt: f.endedAt };
      const habit = wait({ "f2l-1": { gapMs: 1900, lookMs: 1600 } });
      expect(takeawayOf({ rec, facts: now, baselines: null, level: 12 })!.id).toBe("first_pair");
      expect(takeawayOf({ rec, facts: now, baselines: null, level: 12, earlier: habit })!.id).toBe("oll_look");
    });
  });

  it("a short plan is only blamed when it was measured", () => {
    const rec = solves.s7;
    const f = factsOf(rec);
    const about = ["cross_wait"] as const;
    expect(takeawayOf({ rec, facts: f, baselines: null, level: 12, about })!.next).not.toContain("planned for");
    expect(takeawayOf({ rec, facts: { ...f, planMs: 4200 }, baselines: null, level: 12, about })!.next).toContain("You planned for about 4 s.");
    expect(takeawayOf({ rec, facts: { ...f, planMs: 13000 }, baselines: null, level: 12, about })!.next).not.toContain("planned for");
  });

  it("is null for another method", () => expect(takeawayOf({ rec: { ...solves.s2, method: "Roux" }, facts: factsOf(solves.s2), baselines: null })).toBeNull());

  it("never costs less than the threshold it speaks at", () => {
    for (const k of Object.keys(solves)) {
      const t = of(k);
      if (t && t.id !== "clean") expect(t.ms).toBeGreaterThanOrEqual(MIN_COST_MS);
    }
  });
});

it("caseWord names a PLL as cubers do", () => {
  expect(caseWord(unit("pll", { case: { kind: "pll", name: "V", done: true } }))).toBe("the V perm");
  expect(caseWord(unit("oll", { case: { kind: "oll", name: "OLL 24", done: true } }))).toBe("OLL 24");
  expect(caseWord(unit("pll"))).toBe("the PLL");
});
