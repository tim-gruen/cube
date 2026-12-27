import { describe, expect, test } from "bun:test";
import "../../testSetup";
import { type Plants, syntheticHistory } from "../../testing/syntheticHistory";
import { computeFacts } from "../insights/facts";
import { findingsOf } from "../coach/findings";
import { MIN_GAP, gapOf } from "../coach/goal";
import { makePlan } from "../coach/plan";
import { mainRows, rowOf } from "../coach/rows";
import type { CoachRow, Slip } from "../coach/types";
import { mistakeCause } from "./mistakes";

const SLOW = 120_000;
const history = (plants: Plants) => {
  const h = syntheticHistory({ seed: 3, solves: 200, days: 20, plants });
  return mainRows(h.solves.map((s) => rowOf(computeFacts(s, undefined, null)!, s)!));
};
const row = (slips: Slip[], pll = "T") => ({ slips, oll: { case: "OLL 1" }, pll: { case: pll } }) as unknown as CoachRow;
const undo = (over: Partial<Slip> = {}): Slip => ({ kind: "undo", stage: "f2l", ms: 1000, ...over });
const alg = (over: Partial<Slip> = {}): Slip => ({ kind: "alg", stage: "pll", ms: 2000, case: "T", ...over });
const times = (n: number, r: CoachRow) => Array.from({ length: n }, () => r);

describe("what the mistakes were", () => {
  test("one cause, only when it stands out", () => {
    expect(mistakeCause([]).how).toEqual({ id: "mistakes-mixed" });
    expect(mistakeCause(times(4, row([undo({ atStart: true })]))).how.id).toBe("mistakes-mixed");
    expect(mistakeCause(times(5, row([undo({ atStart: true })]))).how.id).toBe("undo-start");
    expect(mistakeCause(times(5, row([undo()]))).how.id).toBe("undo-inside");
    expect(mistakeCause(times(5, row([undo({ stage: "cross" })]))).how.id).toBe("cross-undo");
    // the largest, but not most of it
    const some = [...times(5, row([undo(), undo({ kind: "slot", ms: 700 }), undo({ kind: "twist", ms: 700 })]))];
    expect(mistakeCause(some).words).toBe("most of all turns for nothing in the middle of a pair");
    // four kinds alike: none of them
    const even = row([undo(), undo({ kind: "slot" }), undo({ kind: "twist" }), undo({ stage: "cross" })]);
    expect(mistakeCause(times(9, even))).toEqual({ how: { id: "mistakes-mixed" }, words: "of different kinds", n: 0, share: 0 });
  });
  test("an algorithm by its name, when it is that one", () => {
    expect(mistakeCause([...times(5, row([alg()])), ...times(5, row([]))])).toMatchObject({ how: { id: "alg-wrong", kind: "pll", name: "T" }, n: 5 });
    // a rare slip in a case that comes up all the time; five different ones
    expect(mistakeCause([...times(5, row([alg()])), ...times(40, row([]))]).how).toEqual({ id: "alg-wrong" });
    expect(mistakeCause(["T", "F", "V", "Y", "Z"].map((c) => row([alg({ case: c })], c))).how).toEqual({ id: "alg-wrong" });
    // many go wrong: the worst is where to start, and not said to be all of it
    const all = ["T", "T", "T", "F", "F", "V", "V", "Y", "Y", "Z", "Z"].map((c) => row([alg({ case: c })], c));
    expect(mistakeCause(all)).toMatchObject({ how: { id: "alg-wrong", name: "T" }, words: "mostly OLLs and PLLs that go wrong, most often the T perm", n: 3 });
    // another case's algorithm: it is the look that goes wrong, not the fingers
    expect(mistakeCause(times(5, row([alg({ case: "Ja", did: "Jb" })], "Ja")))).toMatchObject({ how: { id: "misread", kind: "pll", name: "Ja", did: "Jb" }, words: "most often the Jb perm done where the Ja perm was needed" });
  });
  test(
    "read from solves: where a turn was taken back, and what the coach does about it",
    () => {
      const cases: [Plants["mistakeIn"], string, string][] = [
        [undefined, "undo-start", "lookahead"],
        [{ step: "pair", at: 5 }, "undo-inside", "f2l"],
        [{ step: "cross", at: 3 }, "cross-undo", "cross"],
        [{ step: "pll", at: 6 }, "alg-wrong", "drill"],
      ];
      for (const [mistakeIn, id, drill] of cases) {
        const rows = history({ mistakeShare: 0.6, mistakeMs: 3400, mistakeIn });
        expect(mistakeCause(rows).how.id).toBe(id as "undo-start");
        const findings = findingsOf(rows, 12);
        expect(findings.find((f) => f.id === "mistakes")?.how?.id).toBe(id as "undo-start");
        const plan = makePlan({ day: "2026-12-26", minutes: 30, level: 12, rows, gap: gapOf(rows, 12), findings, history: [], solves: 200, minSolves: MIN_GAP });
        // one algorithm has its five minutes; the day is about something else then
        if (drill === "drill") {
          expect(plan.blocks.map((b) => b.spec.type).slice(0, 1)).toEqual(["drill"]);
          expect(plan.blocks[0].minutes).toBe(5);
          expect(plan.blocks.slice(1).some((b) => b.spec.type === "drill")).toBe(false);
          continue;
        }
        expect(plan.blocks.map((b) => b.spec.type)).toEqual([drill as "drill", "solves"]);
        expect(plan.blocks[0].how?.id).toBe(id as "undo-start");
        // then solves in which nothing may go wrong
        expect(plan.blocks[1].spec).toMatchObject({ mark: "clean" });
      }
    },
    SLOW
  );
});
