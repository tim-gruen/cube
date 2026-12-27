import { describe, expect, test } from "bun:test";
import "../../testSetup";
import { syntheticHistory } from "../../testing/syntheticHistory";
import { computeFacts } from "../insights/facts";
import { findingsOf } from "./findings";
import { MIN_GAP, gapOf } from "./goal";
import { hiddenNext, lessonOf, twoStepCases } from "./lessons";
import { draftBlock, makePlan } from "./plan";
import { countBlock } from "./progress";
import { rowOf } from "./rows";
import type { CoachRow, StoredBlock, StoredPlan } from "./types";

const SLOW = 120_000;
const PLANTED = ["pll:Ga", "pll:V", "oll:OLL 9", "oll:OLL 14", "oll:OLL 33"];
const rowsOf = (cases: string[], solves = 400) => {
  const h = syntheticHistory({ seed: 3, solves, plants: cases.length ? { twoSteps: { cases, ms: 700 } } : {} });
  return h.solves.flatMap((s) => rowOf(computeFacts(s, s.cfop)!, s) ?? []).reverse();
};
let made: CoachRow[] | null = null;
const planted = () => (made ??= rowsOf(PLANTED));

/** A row in which only the last layer matters. */
const row = (at: number, name: string, steps: 1 | 2, kind: "oll" | "pll" = "oll"): CoachRow => ({ at, oll: { case: null, look: 0, exec: 0, ok: false }, pll: { case: null, look: 0, exec: 0, ok: false }, [kind]: { case: name, look: 500, exec: steps * 1200, ok: true, steps } }) as unknown as CoachRow;
const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;
const did = (n: number, skill: string, well: boolean): StoredPlan => ({ day: day(n), minutes: 30, level: 12, blocks: [{ skill, startedAt: Date.parse(day(n)), done: 12, target: 12, need: 6, passed: well ? 8 : 2 } as unknown as StoredBlock] });

describe("cases that take two algorithms", () => {
  test(
    "found where they were planted, and nowhere else",
    () => {
      const found = twoStepCases(planted());
      expect(found.map((c) => `${c.kind}:${c.name}`).sort()).toEqual([...PLANTED].sort());
      // a PLL comes up more often than an OLL: first
      expect(found.slice(0, 2).map((c) => c.kind)).toEqual(["pll", "pll"]);
      for (const c of found) expect(c.savedMs!).toBeGreaterThan(500);
      expect(twoStepCases(rowsOf([], 300))).toEqual([]);
      // two algorithms are many turns, and no mistake
      const two = planted().filter((r) => r.pll.steps === 2);
      expect(two.length).toBeGreaterThan(30);
      expect(two.filter((r) => r.pll.ok && r.wrongIn.pll === 0).length).toBeGreaterThan(two.length * 0.9);
    },
    SLOW
  );
  test(
    "a finding with a case to begin with, never called a slow algorithm; the plan has it beside the weakness",
    () => {
      const rows = planted();
      const fs = findingsOf(rows, 12);
      const f = fs.find((x) => x.id === "two-steps:pll")!;
      expect(f.title).toMatch(/^You do the (Ga|V) perm and 1 other PLL with two algorithms\. One is enough\.$/);
      expect(f.skill).toMatch(/^learn:pll:/);
      expect(fs.flatMap((x) => x.cases ?? []).map((c) => `${c.kind}:${c.name}`).filter((c) => PLANTED.includes(c))).toEqual([]);
      for (const minutes of [15, 30, 45] as const) {
        const p = makePlan({ day: day(27), minutes, level: 12, rows, gap: gapOf(rows, 12), findings: fs, history: [], solves: rows.length, minSolves: MIN_GAP });
        const learn = p.blocks.filter((b) => b.skill.startsWith("learn:"));
        expect(learn).toHaveLength(1);
        // short, and before the day's exercise: the solves come last
        expect(p.blocks[0]).toBe(learn[0]);
        expect(learn[0]).toMatchObject({ skill: f.skill!, how: { id: "case-new" }, spec: { type: "drill", learn: "new" } });
        expect(learn[0].why).toMatch(/^It took you two algorithms \d+ of the last \d+ times\.$/);
        expect(Math.abs(p.blocks.reduce((a, b) => a + b.minutes, 0) - minutes)).toBeLessThanOrEqual(minutes * 0.25);
      }
    },
    SLOW
  );
  test("once is a mix-up, and one algorithm lately means it is known", () => {
    expect(twoStepCases([row(3, "OLL 44", 2)])).toEqual([]);
    expect(twoStepCases([row(3, "OLL 44", 1), row(2, "OLL 44", 2), row(1, "OLL 44", 2)])).toEqual([]);
    expect(twoStepCases([row(3, "OLL 44", 2), row(2, "OLL 44", 2)]).map((c) => [c.name, c.two, c.savedMs])).toEqual([["OLL 44", 2, null]]);
    // equally often: the easier algorithm first
    expect(twoStepCases(["OLL 17", "OLL 45"].flatMap((n) => [row(2, n, 2), row(1, n, 2)])).map((c) => c.name)).toEqual(["OLL 45", "OLL 17"]);
  });
});

describe("one at a time, and again", () => {
  const at = Date.parse("2026-11-30");
  const rows = ["OLL 45", "OLL 17"].flatMap((n) => [row(at, n, 2), row(at - 1, n, 2)]);
  const L = "learn:oll:OLL 45";
  test("the next day, then after three, then after seven, then it is learned", () => {
    expect(lessonOf(day(1), rows, [])).toEqual({ kind: "oll", name: "OLL 45", again: false, since: null });
    expect(lessonOf(day(2), rows, [did(1, L, true)])).toMatchObject({ name: "OLL 45", again: true, since: 1 });
    const two = [did(1, L, true), did(2, L, true)];
    // not due, and gone well twice: room for the next
    expect(lessonOf(day(3), rows, two)).toMatchObject({ name: "OLL 17", again: false });
    expect(lessonOf(day(5), rows, two)).toMatchObject({ name: "OLL 45", again: true, since: 3 });
    const three = [...two, did(5, L, true)];
    expect(lessonOf(day(11), rows, three)).toMatchObject({ name: "OLL 17" });
    expect(lessonOf(day(12), rows, three)).toMatchObject({ name: "OLL 45", since: 7 });
    expect(lessonOf(day(30), rows, [...three, did(12, L, true)])).toMatchObject({ name: "OLL 17" });
  });
  test("not well: the next day again; the solves show one algorithm: done; two again after it was learned: once more", () => {
    expect(lessonOf(day(2), rows, [did(1, L, false)])).toMatchObject({ name: "OLL 45", again: false });
    const uses = [row(Date.parse(day(3)), "OLL 45", 1), row(Date.parse(day(2)), "OLL 45", 1), ...rows];
    expect(lessonOf(day(4), uses, [did(1, L, true)])).toMatchObject({ name: "OLL 17" });
    const all = [1, 2, 5, 12].map((n) => did(n, L, true));
    const back = [row(Date.parse(day(20)), "OLL 45", 2), row(Date.parse(day(15)), "OLL 45", 2), ...rows];
    expect(lessonOf(day(21), back, all)).toMatchObject({ name: "OLL 45", again: true, since: null });
  });
  test("read three times, then hidden; after a mistake shown once; only from memory counts as passed", () => {
    const ok = { wrong: false };
    expect([hiddenNext("new", []), hiddenNext("new", [ok, ok]), hiddenNext("new", [ok, ok, ok]), hiddenNext("new", [ok, ok, ok, { wrong: true }]), hiddenNext("again", []), hiddenNext("again", [{ wrong: true }]), hiddenNext("again", [{ wrong: true }, ok])]).toEqual([false, false, true, false, true, false, true]);
    const d = draftBlock("learn:pll:Ga", { rows: [], level: 12, history: [] });
    expect(d).toMatchObject({ title: "Learn the Ga perm, one algorithm instead of two", goal: "From memory without a mistake, in 6 of 12" });
    const b = { ...d, id: "b", skill: "learn:pll:Ga", part: null, why: "", startedAt: 1, done: 0, passed: 0 } as StoredBlock;
    expect(countBlock(b, { attempts: [], solves: [], drill: () => [{ ms: 9000, wrong: false }, { ms: 9000, wrong: false, memory: true }, { ms: 9000, wrong: true, memory: true }] })).toEqual({ done: 3, passed: 1 });
    expect(draftBlock("learn:pll:Ga", { rows: [], level: 12, history: [did(1, "learn:pll:Ga", true)] })).toMatchObject({ title: "The Ga perm again, from memory", target: 8, spec: { learn: "again" } });
  });
});
