/** Who counts a solve for the cross (SolveRecord.crossPractice), and who does not. */
import { afterEach, describe, expect, test } from "bun:test";
import "../testSetup";
import { addSolveInsights, eligibleFacts, primeInsights, recordBestMs, stopBackfill } from "../hooks/useSolveInsights";
import { collectCaseStats } from "../logic/caseStats";
import { candidates } from "../logic/coach/findings";
import type { CoachRow } from "../logic/coach/types";
import { buildBaselines, forPractice } from "../logic/insights/baselines";
import { populationOf } from "../logic/insights/facts";
import { allFacts, solves } from "../logic/insights/testFixtures";
import { judgeSolve, practiceVerdict } from "../logic/insights/verdict";
import type { SolveRecord, StoredSession } from "../types/solve";
import { caseSolves, coachSolves, rowOfSolve, withPractice } from "./coachData";
import { SOLVE_KIND } from "./dbKinds";
import { clearFacts } from "./insightStore";
import { deleteSolve, getSolves, saveSolve } from "./solveStore";

const mark = { length: 6, face: "U" as const };
const plain: SolveRecord = { ...solves.s1, id: "plain", sessionId: "a" };
const forCross: SolveRecord = { ...solves.s13, id: "for-cross", sessionId: "a", timeMs: 5000, endedAt: plain.endedAt + 1000, crossPractice: mark };
const session = { id: "a", name: "a" } as StoredSession;

describe("a solve for the cross", () => {
  afterEach(() => {
    ["plain", "for-cross"].forEach(deleteSolve);
    stopBackfill();
    clearFacts();
  });

  test("keeps its mark in the store; an old record has none", () => {
    const back = SOLVE_KIND.decode(JSON.parse(JSON.stringify(SOLVE_KIND.encode(forCross as never))));
    expect(back.crossPractice).toEqual(mark);
    expect(SOLVE_KIND.valid(forCross as never)).toBe(true);
    expect(SOLVE_KIND.decode(JSON.parse(JSON.stringify(SOLVE_KIND.encode(plain as never))))).not.toHaveProperty("crossPractice");
  });

  test("the coach's solves are without it, the cases with it; taken out by hand it is in neither", () => {
    saveSolve(plain);
    saveSolve(forCross);
    expect(coachSolves().map((s) => s.id)).toEqual(["plain"]);
    expect(caseSolves().map((s) => s.id)).toEqual(["for-cross", "plain"]);
    deleteSolve("for-cross");
    saveSolve({ ...forCross, excluded: true });
    expect(coachSolves(true)).toEqual([]);
    expect(caseSolves().map((s) => s.id)).toEqual(["plain"]);
    expect(collectCaseStats(getSolves()).cases.size).toBeGreaterThan(collectCaseStats([plain]).cases.size);
  });

  test("is no best and nothing that is usual, saved now or read later", () => {
    const pop = populationOf(forCross, forCross.cfop);
    primeInsights([], [session]);
    addSolveInsights(forCross, [session]);
    expect([recordBestMs(pop, Infinity), eligibleFacts().length]).toEqual([null, 0]);
    primeInsights([forCross], [session]);
    expect([recordBestMs(pop, Infinity), eligibleFacts().length]).toEqual([null, 0]);
    addSolveInsights({ ...forCross, id: "same", crossPractice: undefined }, [session]);
    expect([recordBestMs(pop, Infinity), eligibleFacts().length]).toEqual([5000, 1]);
  });

  test("its OLL and PLL count for what those cases take, and nothing else of it", () => {
    const pop = allFacts.at(-1)!.population;
    const same = allFacts.filter((f) => f.population === pop && !f.isDNF);
    const [main, extra] = [same.slice(0, 8), same.slice(8)];
    const without = buildBaselines(pop, main);
    const b = buildBaselines(pop, main, { cases: extra });
    expect({ ...b, cases: null }).toEqual({ ...without, cases: null });
    const seen = (x: typeof b) => Object.values(x.cases).reduce((a, c) => a + c.total.n, 0);
    expect(seen(b)).toBeGreaterThan(seen(without));
  });

  test("judged itself, its time and its cross are held against nothing", () => {
    const f = allFacts.at(-1)!;
    const b = forPractice(buildBaselines(f.population, allFacts.slice(0, -1)));
    expect(b.n).toBeGreaterThan(4);
    const judged = judgeSolve({ rec: null, facts: { ...f, timeMs: 3000 }, earlier: allFacts.slice(0, -1), baselines: b });
    const v = practiceVerdict(judged.verdict);
    expect([v.deltaMs, v.subline, v.state === "pb"]).toEqual([null, null, false]);
    expect(v.headline).not.toMatch(/New best|your usual/);
    expect([...v.good, ...v.bad, ...judged.rest.good, ...judged.rest.bad].filter((x) => x.id === "stage:cross" || x.id === "turn:cross" || x.id === "cross_pause")).toEqual([]);
  });

  test("among the coach's rows only for cases and mistakes: habits and times are asked of the others", () => {
    const row = rowOfSolve(solves.s13)!;
    const main = Array.from({ length: 60 }, (_, i): CoachRow => ({ ...row, id: `m${i}`, at: row.at - i * 1000 }));
    const slip = { kind: "undo" as const, ms: 900 };
    const practised: CoachRow = { ...row, id: "p", at: row.at + 1, ms: 5000, slips: [{ ...slip, stage: "cross" }, { ...slip, stage: "f2l" }] };
    const both = withPractice(main, [practised, { ...practised, id: "other", pop: "Roux|0|cube" }]);
    expect(both.map((r) => r.id).slice(0, 2)).toEqual(["p", "m0"]);
    expect(both).toHaveLength(61);
    expect(both[0].slips.map((s) => s.stage)).toEqual(["f2l"]);
    expect(withPractice([], [practised])).toEqual([]);
    const times = (rows?: CoachRow[]) => candidates(main, 12, rows).filter((c) => !c.set && c.id !== "mistakes");
    expect(times(both)).toEqual(times());
    const seen = (rows?: CoachRow[]) => candidates(main, 12, rows).filter((c) => c.set === "cases:oll").reduce((a, c) => a + c.n, 0);
    if (row.oll.ok && row.oll.case) expect(seen(both)).toBeGreaterThanOrEqual(seen());
  });
});
