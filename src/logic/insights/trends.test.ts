import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { FOCUS_MIN_MS, type Lever, type Trends, buildTrends, leverOfVerdict, pickFocus, quantile, rankLevers, trendPopulation } from "./trends";
import { allFacts } from "./testFixtures";
import type { SolveFacts } from "./types";

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
/** Solve 2 of the fixtures (no skip, no broken step) n times, one a minute, oldest first; `edit(f, i)` changes the i-th. */
function series(n: number, edit: (f: SolveFacts, i: number) => void = () => {}): SolveFacts[] {
  const base = allFacts[1];
  return Array.from({ length: n }, (_, i) => {
    const f = clone(base);
    f.id = `s${i}`;
    f.endedAt = 1_000_000 + i * 60_000;
    edit(f, i);
    return f;
  });
}
const crossOf = (f: SolveFacts) => f.units.find((u) => u.id === "cross")!;
/** The cross's total (no mistakes in it). */
const setCross = (f: SolveFacts, ms: number) => Object.assign(crossOf(f), { totalMs: ms, mistakeMs: 0 });
const lever = (t: Trends | null, id: string) => t!.levers.find((l) => l.id === id);

describe("quantile", () => {
  it("is linear between neighbours", () => {
    expect(quantile([], 0.25)).toBe(0);
    expect(quantile([4, 1, 3, 2, 5], 0.25)).toBe(2);
    expect(quantile([1, 2, 3, 4], 0.25)).toBe(2); // 1.75 rounds up
    expect(quantile([10, 20], 0.9)).toBe(19);
  });
});

describe("buildTrends — the fixtures", () => {
  const t = buildTrends(allFacts);
  it("the newest 12 solves against the 6 before them, at sub-12 (the window's usual is 14.9 s)", () => {
    expect(t).not.toBeNull();
    expect(trendPopulation(allFacts)).toBe("CFOP|0|cube");
    expect(t!).toMatchObject({ population: "CFOP|0|cube", windowN: 12, baseN: 6, level: 12, gyro: false });
  });
  it("every lever but the rotations (no gyroscope), ranked by the gain to your best quarter", () => {
    expect(t!.levers.map((l) => l.id).sort()).toEqual(["auf", "cross", "f2l_between", "f2l_inside", "f2l_turn", "mistakes", "oll_exec", "oll_recog", "pll_exec", "pll_recog"]);
    const gains = t!.levers.map((l) => l.gainOwnMs);
    expect(gains).toEqual([...gains].sort((a, b) => b - a));
  });
  it("the stage totals: window median against the baseline's", () => {
    const solve = t!.stages.find((s) => s.group === "solve")!;
    expect(solve.deltaMs).toBe(solve.recentMs - solve.baseMs!);
    expect(t!.stages.map((s) => s.group)).toEqual(["cross", "f2l", "oll", "pll", "solve"]);
  });
  it("the sparkline ends on the window's figure", () => {
    for (const l of t!.levers) expect(l.spark[l.spark.length - 1]).toBe(l.recentMs);
  });
});

describe("buildTrends — the lever", () => {
  it("gain to your best quarter: the mean excess over the 25th percentile", () => {
    // the window: 12 crosses of 1000…2100; nothing before it
    const t = buildTrends(series(12, (f, i) => setCross(f, 1000 + i * 100)));
    const c = lever(t, "cross")!;
    expect(c.bestQuarterMs).toBe(1275);
    expect(c.recentMs).toBe(1550);
    // excess of 1300…2100 over 1275, each capped at the 90th percentile (1990): (25+…+715+715)/12
    const xs = Array.from({ length: 12 }, (_, i) => Math.max(0, Math.min(1000 + i * 100, 1990) - 1275));
    expect(c.gainOwnMs).toBe(Math.round(xs.reduce((a, x) => a + x, 0) / 12));
    expect(c.baseMs).toBeNull();
    expect(c.trend).toBeNull();
  });
  it("gain to the target: the sub-X cross (the band under the usual 16.9 s: sub-12, as asked; sub-15, 1.94 s)", () => {
    expect(lever(buildTrends(series(12, (f) => setCross(f, 2044))), "cross")).toMatchObject({ targetMs: 1944, gainTargetMs: 100 });
    const t = buildTrends(series(12, (f) => setCross(f, 1900)), { level: 12 });
    const c = lever(t, "cross")!;
    expect(c.targetMs).toBe(1460);
    expect(c.gainTargetMs).toBe(440);
    expect(c.gainOwnMs).toBe(0);
  });
  it("a trend: the window against the 50 solves before it, beyond the noise", () => {
    const worse = buildTrends(series(30, (f, i) => setCross(f, i >= 18 ? 2000 : 1500)));
    expect(lever(worse, "cross")).toMatchObject({ recentMs: 2000, baseMs: 1500, deltaMs: 500, trend: "worse" });
    const steady = buildTrends(series(30, (f, i) => setCross(f, i >= 18 ? 1550 : 1500)));
    expect(lever(steady, "cross")!.trend).toBe("steady");
    const better = buildTrends(series(30, (f, i) => setCross(f, i >= 18 ? 1200 : 1500)));
    expect(lever(better, "cross")!.trend).toBe("better");
  });
  it("mistakes: the mean, not the median (mostly 0)", () => {
    const t = buildTrends(series(12, (f, i) => (f.budget.mistakesMs = i % 4 === 0 ? 1200 : 0)));
    expect(lever(t, "mistakes")!.recentMs).toBe(300); // 3 × 1.2 s in 12
  });
});

describe("buildTrends — what is no sample (as baselines.ts)", () => {
  it("DNFs are left out of the window", () => {
    const t = buildTrends(series(14, (f, i) => (f.isDNF = i === 13 || i === 12)));
    expect(t!.windowN).toBe(12);
    expect(lever(t, "cross")!.points.map((p) => p.id)).not.toContain("s13");
  });
  it("an xcross: no cross, no F2L sample", () => {
    const t = buildTrends(
      series(12, (f, i) => {
        if (i !== 11) return;
        crossOf(f).xcross = true;
        f.units.find((u) => u.id === "f2l-1")!.xcross = true;
      })
    );
    for (const id of ["cross", "f2l_between", "f2l_inside", "f2l_turn"]) expect(lever(t, id)!.points.map((p) => p.id)).not.toContain("s11");
    expect(lever(t, "oll_recog")!.points.map((p) => p.id)).toContain("s11");
  });
  it("an OLL skip: no OLL sample, no AUF sample", () => {
    const t = buildTrends(
      series(12, (f, i) => {
        if (i !== 11) return;
        const oll = f.units.find((u) => u.id === "oll")!;
        Object.assign(oll, { startMove: null, case: { kind: "oll", name: "skip", done: null } });
      })
    );
    for (const id of ["oll_recog", "oll_exec", "auf"]) expect(lever(t, id)!.points.map((p) => p.id)).not.toContain("s11");
    expect(lever(t, "pll_recog")!.points.map((p) => p.id)).toContain("s11");
  });
  it("the sitting: the newest solves with no gap over 30 minutes", () => {
    expect(buildTrends(series(12))!.sittingN).toBe(12);
    expect(buildTrends(series(12, (f, i) => i >= 9 && (f.endedAt += 3_600_000)))!.sittingN).toBe(3);
  });
  it("fewer than 6 solves: nothing", () => {
    expect(buildTrends(series(5))).toBeNull();
    expect(buildTrends(series(6))).not.toBeNull();
  });
  it("rotations: a lever only with rotation data in most of the window; the F2L pauses then from those solves, regrips not counted", () => {
    expect(lever(buildTrends(series(12)), "rotation")).toBeUndefined();
    const gyro = (f: SolveFacts) => {
      f.rotation = { by: { f2l_between: 300 }, fromTurning: 0, list: [] };
      f.budget.idle.rotation = 300;
    };
    const t = buildTrends(series(12, (f, i) => i >= 4 && gyro(f)));
    expect(t!.gyro).toBe(true);
    const r = lever(t, "rotation")!;
    expect(r.recentMs).toBe(300);
    expect(lever(t, "f2l_between")!.points).toHaveLength(8);
    // without: the pauses count the regrips
    const plain = buildTrends(series(12, (f, i) => i >= 8 && gyro(f)));
    expect(plain!.gyro).toBe(false);
    const fb = lever(plain, "f2l_between")!;
    expect(fb.points.at(-1)!.ms).toBe(fb.points[0].ms + 300);
  });
});

describe("the Train link", () => {
  it("OLL recognition: the case that cost the most in all, on its newest solve", () => {
    const t = buildTrends(
      series(12, (f, i) => {
        const oll = f.units.find((u) => u.id === "oll")!;
        oll.case = { kind: "oll", name: i % 3 === 0 ? "OLL 21" : "OLL 45", done: true };
        f.budget.idle.oll_recog = i % 3 === 0 ? 900 : 300;
      })
    );
    expect(lever(t, "oll_recog")!.drill).toEqual({ solveId: "s9", target: { type: "trainer", trainer: "oll", stage: "oll", caseName: "OLL 21" } });
  });
  it("the cross: its trainer, on the window's slowest cross", () => {
    const t = buildTrends(series(12, (f, i) => setCross(f, i === 5 ? 4000 : 1500)));
    expect(lever(t, "cross")!.drill).toEqual({ solveId: "s5", target: { type: "trainer", trainer: "cross", stage: "cross" } });
  });
});

describe("rankLevers / pickFocus / leverOfVerdict", () => {
  const mk = (id: Lever["id"], own: number, target: number | null): Lever => ({ id, gainOwnMs: own, gainTargetMs: target }) as Lever;
  const trends = (levers: Lever[]) => ({ levers }) as Trends;
  it("ranks by your best quarter, or by the target", () => {
    const ls = [mk("cross", 300, 100), mk("f2l_between", 200, 1500), mk("rotation", 250, null)];
    expect(rankLevers(ls, "own").map((l) => l.id)).toEqual(["cross", "rotation", "f2l_between"]);
    expect(rankLevers(ls, "target").map((l) => l.id)).toEqual(["f2l_between", "cross", "rotation"]);
  });
  it("names the top lever from FOCUS_MIN_MS on", () => {
    expect(pickFocus(trends([mk("cross", FOCUS_MIN_MS - 1, 0)]))).toBeNull();
    expect(pickFocus(trends([mk("cross", 400, 0), mk("oll_exec", 600, 0)]))!.id).toBe("oll_exec");
    expect(pickFocus(null)).toBeNull();
  });
  it("keeps the lever shown before while it stays close to the top", () => {
    const ls = [mk("cross", 500, 0), mk("oll_exec", 600, 0)];
    expect(pickFocus(trends(ls), "cross")!.id).toBe("cross"); // 500 ≥ 0.75 × 600
    expect(pickFocus(trends([mk("cross", 400, 0), mk("oll_exec", 600, 0)]), "cross")!.id).toBe("oll_exec");
  });
  it("maps verdict items to levers", () => {
    expect(leverOfVerdict("f2l_between")).toBe("f2l_between");
    expect(leverOfVerdict("auf:end")).toBe("auf");
    expect(leverOfVerdict("mistake:auf")).toBe("auf");
    expect(leverOfVerdict("mistake:broken:pll")).toBe("mistakes");
    expect(leverOfVerdict("stage:cross")).toBe("cross");
    expect(leverOfVerdict("stage:xcross")).toBeNull();
  });
});
