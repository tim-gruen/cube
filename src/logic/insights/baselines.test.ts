import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { buildBaselines, median, stat } from "./baselines";
import { judgeSolve } from "./verdict";
import { FIXTURE_KEYS, allFacts, asLatest, expected, factsFor } from "./testFixtures";
import type { SolveFacts } from "./types";

describe("median / stat", () => {
  it("median of nothing is 0; an even count rounds the mean of the middle two", () => {
    expect(median([])).toBe(0);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2])).toBe(2); // 1.5 rounds up
    expect(median([1, 4, 2, 10])).toBe(3);
  });
  it("stat gives the unscaled MAD", () => {
    expect(stat([1, 2, 3, 4, 100])).toEqual({ median: 3, mad: 1, n: 5 });
  });
});

describe("buildBaselines — fixtures", () => {
  for (const k of FIXTURE_KEYS) {
    it(`${k}: as recorded and as the latest solve`, () => {
      const f = factsFor(k);
      expect(buildBaselines(f.population, allFacts.filter((x) => x.endedAt < f.endedAt))).toEqual(expected[k].asRecorded.baselines);
      const l = asLatest(k);
      expect(buildBaselines(l.facts.population, l.earlier)).toEqual(expected[k].asLatest.baselines);
    });
  }

  it("solve 13 as recorded: the key numbers", () => {
    const f = factsFor("s13");
    const b = buildBaselines(f.population, allFacts.filter((x) => x.endedAt < f.endedAt));
    expect(b.n).toBe(12);
    expect(b.total).toMatchObject({ median: 15100, mad: 1634 });
    expect(b.bestTimeMs).toBe(11935);
    expect(b.groups.cross.totalMs.median).toBe(1511);
    expect(b.groups.f2l.totalMs).toMatchObject({ median: 7937, mad: 991 });
    expect(b.groups.oll.totalMs.median).toBe(2144);
    expect(b.groups.pll.totalMs).toMatchObject({ median: 2819, n: 11 }); // solve 1's broken PLL is left out
    expect(b.idle.f2l_between).toMatchObject({ median: 1160, mad: 405 });
  });
});

describe("buildBaselines — which solves count", () => {
  const base = factsFor("s13");
  const make = (i: number, patch: Partial<SolveFacts> = {}): SolveFacts => ({ ...base, id: `x${i}`, endedAt: 1000 + i, timeMs: 10000 + i * 100, ...patch });

  it("never the solve itself, nor later ones, nor DNF, nor another population (through judgeSolve, which gets them all)", () => {
    const judged = make(10);
    const earlier = [make(1), make(2), make(3, { isDNF: true }), make(4, { population: "Roux|0|cube" }), judged, make(20), make(21), make(22)];
    // 5 usable would make a baseline; only 2 are: still none, and the subline is null
    const { verdict } = judgeSolve({ rec: null, facts: judged, earlier });
    expect(verdict.state).toBe("no-baseline");
    expect(verdict.headline).toBe("Verdicts start after 5 solves — 3 to go.");
  });

  it("the window is the newest 50", () => {
    const earlier = Array.from({ length: 60 }, (_, i) => make(i));
    const b = buildBaselines(base.population, earlier);
    expect(b.n).toBe(50);
    // newest 50: i = 10 … 59 → times 11000 … 15900, median of 50 values
    expect(b.total.median).toBe(Math.round((13400 + 13500) / 2));
    // the fastest of ALL earlier solves, not just the window
    expect(b.bestTimeMs).toBe(10000);
  });

  it("a case keeps its newest 20 occurrences (which ones: the newest)", () => {
    // each copy's OLL look = 100 × i: the newest 20 (i = 10 … 29) have median 1950, all 30 would have 1450
    const earlier = Array.from({ length: 30 }, (_, i) =>
      make(i, { units: base.units.map((u) => (u.id === "oll" ? { ...u, lookMs: 100 * i } : u)) })
    );
    const b = buildBaselines(base.population, earlier);
    const key = Object.keys(b.cases).find((k) => k.startsWith("oll:"))!;
    expect(b.cases[key].look.n).toBe(20);
    expect(b.cases[key].look.median).toBe(1950);
  });
});
