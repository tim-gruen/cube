import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { buildBaselines, skipOf } from "./baselines";
import { buildVerdict, candidates } from "./verdict";
import { FIXTURE_KEYS, type FixtureKey, allFacts, asLatest, asRecorded, expected, factsFor, solves } from "./testFixtures";
import { SITTING_GAP_MS, type SolveFacts, type UnitFacts, type Verdict } from "./types";

const recorded = (k: FixtureKey) => buildVerdict({ rec: solves[k], ...asRecorded(k) });
const latest = (k: FixtureKey) => buildVerdict({ rec: solves[k], ...asLatest(k) });
const items = (xs: Verdict["good"]) => xs.map((x) => [x.id, x.ms]);

describe("buildVerdict — fixtures", () => {
  for (const k of FIXTURE_KEYS) {
    it(`${k} equals expected.json in both scenarios`, () => {
      expect(recorded(k)).toEqual(expected[k].asRecorded.verdict);
      expect(latest(k)).toEqual(expected[k].asLatest.verdict);
    });
  }

  it("solve 13 as recorded: mixed", () => {
    const v = recorded("s13");
    expect(v.state).toBe("mixed");
    expect(v.headline).toBe("Fast cross and OLL — but 2.3 s extra waiting before F2L pairs.");
    expect(v.subline).toBe("−0.70 vs your usual 15.10");
    expect(items(v.good)).toEqual([
      ["stage:cross", 492],
      ["stage:oll", 383],
    ]);
    expect(items(v.bad)).toEqual([
      ["f2l_between", 2292],
      ["mistake:undo", 820],
    ]);
    const between = v.bad[0];
    expect(between.title).toBe("Pauses before F2L pairs");
    expect(between.evidence).toBe("0.72 · 1.12 · 0.78 · 0.83 s = 3.45 s, your usual is 1.16 s.");
    expect(between.replay).toEqual({ fromMs: 2822, toMs: 4238, fromMove: 14, toMove: 15 });
    expect(between.drill).toEqual({ type: "trainer", trainer: "f2l", stage: "f2l-1" });
    const undo = v.bad[1];
    expect(undo.title).toBe("Undo in pair 2 (F' … F)");
    expect(undo.evidence).toBe("F' — 0.52 s — F back.");
    // an undo in F2L trains F2L from this cross (addendum 2.2.4), not the case's algorithm
    expect(undo.drill).toEqual({ type: "trainer", trainer: "f2l", stage: "f2l-1", redo: true });
  });

  it("solve 13 as the latest: mixed, against all the others", () => {
    const v = latest("s13");
    expect(v.state).toBe("mixed");
    expect(v.headline).toBe("Fast cross and OLL — but 2.4 s extra waiting before F2L pairs.");
    expect(v.subline).toBe("−0.49 vs your usual 14.89");
    expect(items(v.good)).toEqual([
      ["stage:oll", 426],
      ["stage:cross", 405],
    ]);
    expect(items(v.bad)).toEqual([
      ["f2l_between", 2396],
      ["mistake:undo", 820],
      ["stage:pll", 591],
    ]);
    // a slow stage the other items do not explain has its own row (UX M1)
    expect(v.bad[2].title).toBe("PLL V 3.21 s");
  });

  it("solve 4 as recorded: no baseline yet, the undo only", () => {
    const v = recorded("s4");
    expect(v.state).toBe("no-baseline");
    expect(v.headline).toBe("Verdicts start after 5 solves — 2 to go.");
    expect(v.subline).toBeNull();
    expect(items(v.bad)).toEqual([["mistake:undo", 767]]);
    expect(v.bad[0].title).toBe("Undo in PLL Ga (D' … D)");
  });

  it("solve 4 as the latest: a PB, one ✗ at most", () => {
    const v = latest("s4");
    expect(v.state).toBe("pb");
    expect(v.headline).toBe("New best — 11.94 (was 13.41). F2L in 5.85 s — 2.6 s under your usual.");
    expect(v.subline).toBe("−2.96 vs your usual 14.89");
    expect(items(v.good)).toEqual([["stage:f2l", 2557]]);
    expect(v.good[0].best).toBe(true);
    expect(items(v.bad)).toEqual([["mistake:undo", 767]]);
  });

  it("solve 1: the PLL fell apart", () => {
    const a = recorded("s1");
    expect(a.state).toBe("broken");
    expect(a.headline).toBe("PLL Ab fell apart: 16.8 s lost.");
    expect(a.subline).toBeNull();
    expect(items(a.bad)).toEqual([["mistake:broken:pll", 16824]]);
    expect(a.bad[0].title).toBe("Your PLL Ab went wrong at move 4 (L' instead of L2)");
    expect(a.bad[0].evidence).toBe("F R' F L2 F' R F L2 F2 — move 4 was L'. 16.82 s until a clean PLL (Rb) came up. Not counted in your PLL average.");
    // Show me starts a second before the divergence, at most 4 s (UX S8)
    expect(a.bad[0].replay).toEqual({ fromMs: 11662, toMs: 15662, fromMove: 59, toMove: 112 });
    const b = latest("s1");
    expect(b.state).toBe("broken");
    expect(b.headline).toBe("PLL Ab fell apart — on pace for about 13.2 s until then.");
    expect(b.subline).toBe("+16.69 vs your usual 14.65");
    expect(items(b.good)).toEqual([
      ["stage:f2l", 1615],
      ["stage:oll", 372],
    ]);
    expect(items(b.bad)).toEqual([["mistake:broken:pll", 18091]]);
  });

  it("from facts alone: the 18 solves' states, a repeat in solve 9, a faster solve 10", () => {
    const vs = allFacts.map((facts) => buildVerdict({ rec: null, facts, earlier: allFacts }));
    expect(vs.map((v) => v.state)).toEqual([
      "broken",
      "no-baseline",
      "no-baseline",
      "no-baseline",
      "no-baseline",
      "mixed",
      "bad",
      "mixed",
      "mixed",
      "bad",
      "bad",
      "bad",
      "mixed",
      "mixed",
      "bad",
      "mixed",
      "mixed",
      "mixed",
    ]);
    expect(vs[8].bad.find((x) => x.id === "f2l_inside")).toMatchObject({ streak: 2, show: "repeat" });
    expect(vs[9].headline).toBe("1.9 s under your usual — but 0.5 s lost to an undone move in pair 2.");
  });

  it("caps: at most 2 ✓ and 3 ✗; on a PB at most 1 ✗", () => {
    const all = [
      ...allFacts.map((facts) => buildVerdict({ rec: null, facts, earlier: allFacts })),
      ...allFacts.map((f) =>
        buildVerdict({ rec: null, facts: { ...f, endedAt: Number.MAX_SAFE_INTEGER }, earlier: allFacts.filter((x) => x.id !== f.id).map((x) => ({ ...x, endedAt: 0 })) })
      ),
    ];
    for (const v of all) {
      expect(v.good.length).toBeLessThanOrEqual(2);
      expect(v.bad.length).toBeLessThanOrEqual(v.state === "pb" ? 1 : 3);
    }
  });
});

describe("buildVerdict — streaks and DNF", () => {
  // Solve 13's facts carry an 820 ms undo: a "mistake:undo" candidate in every copy, baseline or not.
  const base = factsFor("s13");
  const series = (gapsMin: number[]): SolveFacts[] => {
    let at = 1_800_000_000_000;
    return gapsMin.map((g, i) => {
      at += g * 60_000;
      return { ...base, id: `streak-${i}`, endedAt: at };
    });
  };

  it("the fourth solve in a row moves the topic to the Session focus card", () => {
    const fs = series([0, 2, 2, 2]);
    const v = buildVerdict({ rec: null, facts: fs[3], earlier: fs });
    expect(v.bad.find((x) => x.id === "mistake:undo")).toBeUndefined();
    expect(v.focus).toMatchObject({ id: "mistake:undo", streak: 4 });
    // with a baseline (the export, days earlier), a repeat still leads the headline, in short form
    const third = buildVerdict({ rec: null, facts: fs[2], earlier: [...allFacts, ...fs] });
    expect(third.bad.find((x) => x.id === "mistake:undo")).toMatchObject({ streak: 3, show: "repeat" });
    expect(third.headline).toBe("Fast cross — but 2.3 s extra waiting before F2L pairs again.");
  });

  it("a break of more than 30 minutes resets the streak", () => {
    const fs = series([0, 2, 2, SITTING_GAP_MS / 60_000 + 1]);
    const v = buildVerdict({ rec: null, facts: fs[3], earlier: fs });
    expect(v.bad[0]).toMatchObject({ id: "mistake:undo", streak: 1, show: "row" });
    expect(v.focus).toBeNull();
  });

  it("a DNF: state dnf, and it is not in later baselines", () => {
    const dnf = { ...base, id: "dnf", isDNF: true };
    const v = buildVerdict({ rec: null, facts: dnf, earlier: allFacts });
    expect(v.state).toBe("dnf");
    expect(v.headline).toBe("DNF — not counted in your averages.");
    expect(v.good).toEqual([]);
    expect(v.bad).toEqual([]);
    const later = { ...base, id: "later", endedAt: base.endedAt + 1 };
    const withDnf = buildBaselines(later.population, [...allFacts, dnf].filter((x) => x.endedAt < later.endedAt));
    const without = buildBaselines(later.population, allFacts.filter((x) => x.endedAt < later.endedAt));
    expect(withDnf).toEqual(without);
  });
});

describe("buildVerdict — skips and AUF items", () => {
  const base = factsFor("s13");
  const latestOf = (f: SolveFacts) => buildVerdict({ rec: null, facts: { ...f, endedAt: Number.MAX_SAFE_INTEGER }, earlier: allFacts.map((x) => ({ ...x, endedAt: 0 })) });
  /** Solve 13 with its PLL turned into a PLL skip: only the AUF, 0.4 s. */
  const pllSkip = (): SolveFacts => {
    const units = base.units.map((u): UnitFacts =>
      u.id === "pll" ? { ...u, case: { kind: "pll", name: "skip", done: null }, totalMs: 400, gapMs: 400, lookMs: 0, aufMs: 100, pauseMs: 0, turnMs: 300, mistakeMs: 0, moves: 1, rawMoves: 1, endMove: u.startMove } : u
    );
    const saved = 3211 - 400;
    return { ...base, id: "skip", units, timeMs: base.timeMs - saved };
  };

  it("a PLL skip is never a fast stage, a best or a PB driver; the headline says it neutrally", () => {
    const v = latestOf(pllSkip());
    expect(v.good.some((x) => x.id === "stage:pll")).toBe(false);
    expect(v.headline).toContain("with a PLL skip");
    expect(v.headline).not.toContain("PLL in");
  });

  it("a skipped unit is left out of the baselines", () => {
    const later = { ...base, id: "later", endedAt: Number.MAX_SAFE_INTEGER };
    const withSkip = buildBaselines(later.population, [...allFacts, { ...pllSkip(), endedAt: base.endedAt + 1 }]);
    const without = buildBaselines(later.population, allFacts);
    expect(withSkip.units.pll.totalMs).toEqual(without.units.pll.totalMs);
    expect(withSkip.groups.pll.totalMs).toEqual(without.groups.pll.totalMs);
    expect(withSkip.idle.pll_recog).toEqual(without.idle.pll_recog);
  });

  it("a PLL skip with an AUF: seeing the skip is no slow final AUF, nor a sample of the usual one (A3)", () => {
    const withEnd = (id: string, skip: boolean, cost: number): SolveFacts => ({
      ...base,
      id,
      units: base.units.map((u) =>
        u.id !== "pll"
          ? u
          : skip
            ? { ...pllSkip().units.find((x) => x.id === "pll")!, auf: { turns: 0, spanMs: 0, costMs: 0, post: { turns: 1, spanMs: 0, costMs: cost } } }
            : { ...u, auf: { turns: 0, spanMs: 0, costMs: 0, post: { turns: 1, spanMs: 80, costMs: cost } } }
      ),
    });
    expect(latestOf(withEnd("skip", true, 620)).bad.some((x) => x.id === "auf:end")).toBe(false);
    // the same cost after a PLL: a slow final AUF
    expect(latestOf(withEnd("pll", false, 620)).bad.some((x) => x.id === "auf:end")).toBe(true);
    const later = { ...base, endedAt: Number.MAX_SAFE_INTEGER };
    const withSkip = buildBaselines(later.population, [...allFacts, { ...withEnd("skip", true, 620), endedAt: base.endedAt + 1 }]);
    expect(withSkip.auf.end).toEqual(buildBaselines(later.population, allFacts).auf.end);
  });

  it("auf:oll fires at cost − usual ≥ 400 (not at 399), and not when the unit's AUF fumble is its own item", () => {
    const withCost = (id: string, cost: number, endedAt: number): SolveFacts => ({
      ...base,
      id,
      endedAt,
      units: base.units.map((u) => (u.id === "oll" ? { ...u, auf: { turns: 2, spanMs: 600, costMs: cost } } : u)),
    });
    const earlier = [0, 1, 2, 3, 4].map((i) => withCost(`e${i}`, 0, 1000 + i));
    const judge = (f: SolveFacts) => buildVerdict({ rec: null, facts: f, earlier });
    expect(judge(withCost("x", 400, 2000)).bad.concat(judge(withCost("x", 400, 2000)).bad).some((x) => x.id === "auf:oll")).toBe(true);
    expect(judge(withCost("y", 399, 2000)).bad.some((x) => x.id === "auf:oll")).toBe(false);
    const fumbled = { ...withCost("z", 900, 2000), mistakes: [...base.mistakes, { kind: "auf" as const, unit: "oll", fromMove: 42, toMove: 43, fromMs: 0, toMs: 500, ms: 500 }] };
    const v = judge(fumbled);
    expect(v.bad.some((x) => x.id === "auf:oll")).toBe(false);
    expect(v.bad.some((x) => x.id === "mistake:auf")).toBe(true);
  });
});

describe("buildVerdict — xcross (A2)", () => {
  const base = factsFor("s13");
  const earlier = allFacts.map((x) => ({ ...x, endedAt: 0 }));
  const b = buildBaselines(base.population, earlier);
  const c = base.units.find((u) => u.id === "cross")!;
  const p = base.units.find((u) => u.id === "f2l-1")!;
  const usual = b.units.cross.totalMs.median + b.units["f2l-1"].totalMs.median;
  /** Solve 13 with its cross and pair 1 done as an xcross of `ms`. */
  const xcross = (ms: number): SolveFacts => {
    const units = base.units.map((u): UnitFacts => {
      if (u.id === "cross") return { ...u, xcross: true, endMove: p.endMove, rawMoves: u.rawMoves + p.rawMoves, moves: u.moves + p.moves, totalMs: ms, turnMs: ms - u.lookMs, pauseMs: 0, mistakeMs: 0 };
      if (u.id === "f2l-1") return { ...u, xcross: true, startMove: null, endMove: null, rawMoves: 0, moves: 0, totalMs: 0, gapMs: 0, lookMs: 0, pauseMs: 0, turnMs: 0, mistakeMs: 0, aufMs: 0 };
      return u;
    });
    return { ...base, id: "xc", endedAt: Number.MAX_SAFE_INTEGER, units, timeMs: base.timeMs - (c.totalMs + p.totalMs - ms) };
  };
  const all = (f: SolveFacts) => candidates(null, f, b);

  it("a slow xcross is no slow cross, no F2L item and no skip", () => {
    const { good, bad } = all(xcross(usual + 3000));
    expect(bad.filter((x) => /cross|f2l/.test(x.id)).map((x) => x.id)).toEqual([]);
    expect(good.some((x) => x.id === "stage:xcross")).toBe(false);
    expect(skipOf(xcross(usual + 3000))).toBeNull();
    expect(buildVerdict({ rec: null, facts: xcross(usual + 3000), earlier }).headline).not.toContain("skip");
  });

  it("a fast one is a ✓ against the usual cross + pair", () => {
    const item = all(xcross(usual - 1500)).good.find((x) => x.id === "stage:xcross");
    expect(item).toMatchObject({ ms: 1500, title: `XCross ${((usual - 1500) / 1000).toFixed(2)} s` });
  });

  it("is left out of the cross and F2L baselines", () => {
    const withX = buildBaselines(base.population, [...earlier, { ...xcross(usual + 3000), endedAt: 1 }]);
    expect(withX.units.cross).toEqual(b.units.cross);
    expect(withX.units["f2l-1"]).toEqual(b.units["f2l-1"]);
    expect(withX.groups.cross).toEqual(b.groups.cross);
    expect(withX.groups.f2l).toEqual(b.groups.f2l);
    expect(withX.idle.cross_pause).toEqual(b.idle.cross_pause);
  });
});
