import { describe, expect, test } from "bun:test";
import type { SolveRecord } from "../../types/solve";
import { recordOf, rng, turns } from "../../testing/madeSolve";
import { casesOf } from "../coach/cases";
import { variants } from "../insights/algCompare";
import { falseShare, pullIn, pullRates } from "./chance";
import { effortOfTokens, fairOf, fitPace } from "./fair";
import { bareTokens, follow, writtenAs } from "./follow";
import { executionsOf, keyOf, undoneIn } from "./read";
import { algReport, reportOf } from "./report";
import type { AlgReportRow, Execution } from "./types";

const FIRST = ["F", "R'", "D", "L", "B'", "D'", "F'"];
const PAIRS = ["U R U' R'", "U' L' U L", "U L U' L'", "U' R' U R"];
const T_OLL = "R U R' U' R' F R F'"; // OLL 33
const T_PLL = "R U R' U' R' F R2 U' R' U' R U R' F'";
const UB = "R' U R' U' R' U' R' U R U R2";
const UB_SLICE = "M2 U' M U2 M' U' M2";

type Step = string | { move: string; gap: number };
/** Every step a list of turns, 100 ms apart, a half turn in two quarters as the cube reports it. */
const quartersOf = (alg: string): string[] => turns(alg).flatMap((m) => (m.endsWith("2") ? [m[0], m[0]] : [m]));

let count = 0;
/** A solve with these turns in the last layer; how it got there is always the same. */
function made(oll: readonly Step[], pll: readonly Step[], look = 800): SolveRecord {
  let at = 0;
  const timed: { move: string; relativeMs: number }[] = [];
  const add = (steps: readonly Step[], first: number, gap = 100) =>
    steps.forEach((s, i) => {
      const { move, gap: own } = typeof s === "string" ? { move: s, gap: i ? gap : first } : s;
      timed.push({ move, relativeMs: (at += own) });
    });
  add(FIRST, 0);
  for (const p of PAIRS) add(quartersOf(p), 500);
  add(oll, look);
  add(pll, look);
  const id = `s${count++}`;
  return recordOf({ id, sessionId: "a", timed, endedAt: 1_700_000_000_000 + count * 60_000, moveCount: timed.length });
}
const last = (r: SolveRecord, kind: "oll" | "pll"): Execution => executionsOf(r).find((x) => x.kind === kind)!;
const paced = (alg: string, gapOf: (i: number) => number): Step[] => quartersOf(alg).map((move, i) => (i ? { move, gap: Math.round(gapOf(i)) } : move));

describe("reading an execution", () => {
  test("a clean solve: both cases, their times, no fault", () => {
    const r = made(quartersOf(T_OLL), quartersOf(T_PLL));
    const [oll, pll] = [last(r, "oll"), last(r, "pll")];
    expect([oll.name, pll.name]).toEqual(["OLL 33", "T"]);
    expect([oll.whole, pll.whole]).toEqual([true, true]);
    expect([oll.faults, pll.faults]).toEqual([[], []]);
    expect(oll.turnMs).toBe(700);
    expect(oll.seeMs).toBe(800);
    expect(executionsOf(r).filter((x) => x.kind === "f2l").every((x) => x.faults.length === 0)).toBe(true);
  });

  test("two algorithms that do the same are two algorithms", () => {
    const [a, b] = [UB, UB_SLICE].map((alg) => last(made(quartersOf(T_OLL), quartersOf(alg)), "pll"));
    expect([a.name, b.name]).toEqual(["Ub", "Ub"]);
    expect(a.key).not.toBe(b.key);
    expect([a.whole, b.whole]).toEqual([true, true]);
  });

  test("slices, wide turns and half turns in quarters are no mistake", () => {
    for (const alg of ["r U R' U R U2 r2 U' R U' R' U2 r", "M' R' U' R U' R' U2 R U' M", "r U r' R U R' U' r U' r'"]) {
      const x = last(made(quartersOf(alg), quartersOf(T_PLL)), "oll");
      expect(x.faults).toEqual([]);
      expect(x.whole).toBe(true);
    }
  });

  test("turns taken back: what they cost, and which written turn was due", () => {
    const q = quartersOf(T_PLL);
    const slip: Step[] = [...q.slice(0, 5), "U", "U'", ...q.slice(5)];
    const x = last(made(quartersOf(T_OLL), slip), "pll");
    expect(x.faults).toMatchObject([{ kind: "undone", ms: 200 }]);
    expect(x.whole).toBe(false);
    const w = writtenAs("pll", "T", [x]);
    expect(follow(x, w)!.slips).toEqual([5]);
  });

  test("a side that springs back for a moment is none", () => {
    const q = quartersOf(T_PLL);
    const x = last(made(quartersOf(T_OLL), [...q.slice(0, 5), { move: "U", gap: 60 }, { move: "U'", gap: 60 }, ...q.slice(5)]), "pll");
    expect(x.faults).toEqual([]);
  });

  test("taken back to the start: begun again", () => {
    const x = last(made(quartersOf(T_OLL), ["R", "U", "R'", "U'", "U", "R", "U'", "R'", ...quartersOf(T_PLL)]), "pll");
    expect(x.faults.map((f) => f.kind)).toEqual(["restarted"]);
  });

  test("the right algorithm from the wrong side, and then what was left", () => {
    // told by the turns: what they do together is no single algorithm, and its first half is the case's own
    const all = ["", "U", "U2", "U'"].flatMap((y) => ["", "U", "U2", "U'"].map((z) => last(made(quartersOf(T_OLL), quartersOf(`${UB} ${y} ${UB} ${z}`)), "pll")));
    const wrong = all.filter((x) => x?.name === "Ub");
    expect(wrong.length).toBeGreaterThan(0);
    for (const x of wrong) {
      expect(x.faults.map((f) => f.kind)).toContain("wrongSide");
      expect(x.whole).toBe(false);
    }
  });

  test("the top: one turn too far and back is told, a quick U2 is not", () => {
    const pll = quartersOf(T_PLL);
    expect(last(made(quartersOf(T_OLL), ["U", { move: "U", gap: 60 }, ...pll]), "pll").faults).toEqual([]);
    expect(last(made(quartersOf(T_OLL), ["U", { move: "U'", gap: 300 }, "U'", ...pll]), "pll").faults.map((f) => f.kind)).toEqual(["auf"]);
    expect(last(made(quartersOf(T_OLL), [...pll, "U", { move: "U", gap: 400 }, "U"]), "pll").faults.map((f) => f.kind)).toEqual(["lastTurn"]);
  });

  test("loops are found once, the widest", () => {
    expect(undoneIn(["R", "U", "U'", "R'", "F"])).toEqual([{ from: 0, to: 3 }]);
    expect(undoneIn(turns(T_PLL))).toEqual([]);
  });

  test("a key is the same from all sides and without the top around it", () => {
    expect(keyOf(turns("U2 R U R' U' R' F R F' U")).key).toBe(keyOf(turns("F U F' U' F' L F L'")).key);
  });

  test("a DNF or another method gives nothing", () => {
    const r = made(quartersOf(T_OLL), quartersOf(T_PLL));
    expect(executionsOf({ ...r, isDNF: true })).toEqual([]);
    expect(executionsOf({ ...r, method: "Roux" as SolveRecord["method"] })).toEqual([]);
  });
});

test("bareTokens keeps a U that is another side under an x", () => {
  expect(bareTokens("U x R2 F R F' R U2 r' U r U2 x'").at(-1)).toBe("U2");
  expect(bareTokens("U' R U R' U2")).toEqual(["R", "U", "R'"]);
});

describe("chance", () => {
  test("few values are pulled in more than many", () => {
    const wide = [[0.3, 0.1], [-0.2, 0], [0.1, -0.1, 0.2], [-0.3, -0.1]];
    const [one, many] = pullIn([[0.4], Array.from({ length: 20 }, (_, i) => 0.4 + (i % 2 ? 0.1 : -0.1)), ...wide]);
    expect(one.value).toBeLessThan(many.value);
    expect(one.hi - one.lo).toBeGreaterThan(many.hi - many.lo);
    expect(many.value).toBeLessThanOrEqual(0.4);
  });
  test("one failure of one is no rate of 100 %", () => {
    const [a] = pullRates([{ k: 1, n: 1 }, ...Array.from({ length: 30 }, () => ({ k: 1, n: 10 }))]);
    expect(a.value).toBeLessThan(0.3);
    expect(a.p).toBeGreaterThan(0.05);
  });
  test("the share of false claims grows with the number of questions", () => {
    expect(falseShare([0.01, 0.5, 0.9])[0]).toBeCloseTo(0.03);
    expect(falseShare([0.01, 0.02, 0.03])).toEqual([0.03, 0.03, 0.03].map((x) => expect.closeTo(x) as unknown as number));
  });
});

describe("the fit", () => {
  const algs = casesOf("oll").slice(0, 40).map((c) => bareTokens(variants("oll", c.name)[0].alg));
  const point = (tokens: string[], i: number, ms: number) => ({ id: String(i), turns: tokens.length, effort: effortOfTokens(tokens), ms, weight: 5 });
  test("finds the pace in spite of some slow ones, and most are not 'over'", () => {
    const r = rng(3);
    const truth = [100, 40, 50] as const;
    const points = algs.map((a, i) => point(a, i, fairOf(truth, { turns: a.length, effort: effortOfTokens(a) }) * Math.exp(r.normal() * 0.1) * (i % 8 === 0 ? 1.6 : 1)));
    const fit = fitPace(points)!;
    const off = points.filter((_, i) => i % 8).map((p) => p.ms / fairOf(fit, p));
    expect(off.reduce((a, b) => a + b, 0) / off.length).toBeCloseTo(1, 1);
    const over = points.filter((p) => p.ms > fairOf(fit, p)).length / points.length;
    expect(over).toBeGreaterThan(0.35);
    expect(over).toBeLessThan(0.65);
  });
  test("too few algorithms: a pace a turn, or nothing", () => {
    expect(fitPace([])).toBeNull();
    expect(fitPace(algs.slice(0, 4).map((a, i) => point(a, i, a.length * 100)))).toEqual([0, 100, 0]);
  });
});

/** A made-up solver: every OLL and PLL by the first way in the list, each turn at one pace, with some chance in it. */
function history(n: number, seed: number, { slow = "", slip = "", stopAt = -1 }: { slow?: string; slip?: string; stopAt?: number } = {}): SolveRecord[] {
  const r = rng(seed);
  // few enough cases to see each of them some ten times
  const [olls, plls] = [casesOf("oll").slice(20, 32), casesOf("pll").filter((c) => !/^N|^[HZ]/.test(c.name))];
  const steps = (kind: "oll" | "pll", name: string, day: number): Step[] => {
    const alg = variants(kind, name)[0].alg;
    const pace = r.spread(105, 0.1) * day * (name === slow ? 1.6 : 1);
    const out = paced(alg, (i) => r.spread(pace, 0.25) + (name === slip && i === stopAt ? 300 : 0));
    if (name === slip && stopAt < 0 && r.next() < 0.6) out.splice(4, 0, { move: "D", gap: 200 }, { move: "D'", gap: 200 });
    return out;
  };
  return Array.from({ length: n }, (_, i) => {
    const day = r.spread(1, 0.08);
    return made(steps("oll", olls[i % olls.length].name, day), steps("pll", plls[i % plls.length].name, day), Math.round(r.spread(800, 0.2)));
  });
}
const row = (rows: readonly AlgReportRow[], name: string) => rows.find((r) => r.name === name)!;
const lastRows = (rows: readonly AlgReportRow[]) => rows.filter((r) => r.kind !== "f2l");

describe("the report", () => {
  test("a solver with no weakness: next to nothing is called one", () => {
    let claims = 0;
    let asked = 0;
    for (const seed of [1, 2, 3]) {
      const rows = lastRows(algReport(history(120, seed)));
      asked += rows.length * 2;
      claims += rows.filter((r) => r.failureConfidence !== "unsure").length + rows.filter((r) => r.seeConfidence === "clear").length;
      expect(rows.every((r) => r.failures === 0)).toBe(true);
    }
    expect(claims / asked).toBeLessThan(0.05);
  });

  test("the slow algorithm is found and stands on top", () => {
    const rows = lastRows(algReport(history(120, 4, { slow: "Y" })));
    const y = row(rows, "Y");
    expect(y.pace!.confidence).toBe("clear");
    expect(y.pace!.over).toBeGreaterThan(0.3);
    expect(rows.reduce((a, b) => (b.loss.turning > a.loss.turning ? b : a)).name).toBe("Y");
    expect(y.lossPerSolveMs).toBe(y.loss.turning + y.loss.seeing + y.loss.faults);
  });

  test("the one that goes wrong is found, with the turn", () => {
    const rows = lastRows(algReport(history(120, 5, { slip: "T" })));
    const t = row(rows, "T");
    expect(t.failures).toBeGreaterThan(2);
    expect(t.failureKinds.undone).toBe(t.failures);
    expect(t.failureConfidence).toBe("clear");
    expect(t.slipAt?.token).toBe(4);
    expect(rows.filter((r) => r.failureConfidence === "clear")).toHaveLength(1);
  });

  test("the turn at which the hands stand still", () => {
    const rows = lastRows(algReport(history(120, 6, { slip: "T", stopAt: 5 })));
    expect(row(rows, "T").stop).toMatchObject({ token: 5, move: "F" });
    expect(row(rows, "T").failures).toBe(0);
  });

  test("what is already read can be put together later: the same answer", () => {
    const solves = history(30, 7);
    expect(reportOf(solves.flatMap((s) => executionsOf(s)))).toEqual(algReport(solves));
  });

  test("nothing in, nothing out", () => expect(algReport([])).toEqual([]));
});
