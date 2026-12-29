import "../../testSetup";
import { describe, expect, test } from "bun:test";
import { lastLayerSolve, quartersOf } from "../../testing/madeSolve";
import { variants } from "../insights/algCompare";
import { computeFacts } from "../insights/facts";
import type { AlgSlip } from "../insights/types";
import { syntheticHistory } from "../../testing/syntheticHistory";
import { findingsOf } from "./findings";
import { MIN_GAP, gapOf } from "./goal";
import { type PlanInput, makePlan, smallOf } from "./plan";
import { rowOf } from "./rows";
import { sameTurnFindings, sameTurns } from "./sameTurn";
import type { CoachRow, StoredBlock, StoredPlan } from "./types";

const OLL_16 = "r U r' R U R' U' r U' r'";
const MIDDLE: AlgSlip = { alg: OLL_16, token: 3, right: "R U R' U'", made: "U R U' R'" };
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1, 12);
/** A row in which only the OLL matters; `days` ago is its place in the list. */
const row = (at: AlgSlip | null, name = "OLL 16", i = 0): CoachRow =>
  ({ id: `${name}${i}`, at: T0 - i * DAY, oll: { case: name, look: 0, exec: 0, ok: !at }, pll: { case: null, look: 0, exec: 0, ok: false }, slips: at ? [{ kind: "alg", stage: "oll", ms: 2400, case: name, at }] : [] }) as unknown as CoachRow;
/** Newest first. */
const rows = (xs: (AlgSlip | null)[], name?: string) => xs.map((x, i) => row(x, name, i));

describe("the same turn going wrong each time", () => {
  test("which case, how often of how many, which turns were made and which are right, and its drill", () => {
    const [f, ...rest] = sameTurnFindings(rows([MIDDLE, MIDDLE, null, MIDDLE]));
    expect(rest).toEqual([]);
    expect(f.title).toBe("OLL 16 goes wrong at the same place: 3 of the last 4 times you turned U R U' R' after r U r'. It is R U R' U'.");
    expect(f).toMatchObject({ id: "same-turn:oll:OLL 16", skill: "fix:oll:OLL 16", how: { id: "alg-wrong", kind: "oll", name: "OLL 16" }, evidence: [`Your algorithm is ${OLL_16}.`, "Each time it cost you about 2.4 s."] });
    const left: AlgSlip = { alg: "r' U' r R' U' R U r' U r", token: 6, right: "U", made: "r' U r", leftOut: true };
    expect(sameTurnFindings(rows([left, left, left], "OLL 15"))[0].title).toBe("OLL 15 goes wrong at the same place: all 3 times you left out the U after r' U' r R' U' R.");
  });
  test("not with two, not in less than half, not when the newest two went well, not at different turns", () => {
    const at = (token: number) => ({ ...MIDDLE, token });
    expect(sameTurns(rows([MIDDLE, MIDDLE]))).toEqual([]);
    expect(sameTurns(rows([MIDDLE, MIDDLE, MIDDLE, null, null, null, null]))).toEqual([]);
    expect(sameTurns(rows([null, null, MIDDLE, MIDDLE, MIDDLE]))).toEqual([]);
    expect(sameTurns(rows([at(1), at(3), at(5), at(7)]))).toEqual([]);
    expect(sameTurns(rows([MIDDLE, null, MIDDLE, MIDDLE]))).toHaveLength(1);
  });
  test("twice in one solve is once", () => {
    const twice = row(MIDDLE);
    twice.slips = [...twice.slips, ...twice.slips];
    expect(sameTurns([twice, row(MIDDLE, "OLL 16", 1)])).toEqual([]);
  });
  test("turned now this way, now that: the turn is named, not what was made", () => {
    const made = (m: string) => ({ ...MIDDLE, made: m });
    expect(sameTurnFindings(rows([made("U"), made("F"), made("L"), made("R'")]))[0].title).toBe("OLL 16 goes wrong at the same place: all 4 times it broke at the R after r U r'.");
  });
  test("found from the turns of whole solves", () => {
    const chosen = (name: string) => variants("oll", name).find((v) => v.isDefault)!.alg;
    const read = (oll: string) => {
      const r = lastLayerSolve(quartersOf(oll), quartersOf("R U R' U' R' F R2 U' R' U' R U R' F'"));
      return rowOf(computeFacts(r, r.cfop)!, r)!;
    };
    const wrong = `r U r' U R U' R' r U' r' U2 ${chosen("OLL 11")}`;
    const found = sameTurns([read(wrong), read(OLL_16), read(wrong), read(wrong)]);
    expect(found).toMatchObject([{ kind: "oll", name: "OLL 16", times: 3, of: 4, slip: MIDDLE }]);
  });
});

describe("in the plan", () => {
  const history = syntheticHistory({ seed: 3, solves: 60 }).solves.flatMap((s) => rowOf(computeFacts(s, s.cfop)!, s) ?? []).reverse();
  const newest = Math.max(...history.map((r) => r.at));
  // three of them on top of a plain history: the newest solves with their OLL gone wrong
  const planted = history.map((r, i): CoachRow => (i < 3 ? { ...r, oll: { ...r.oll, case: "OLL 16", ok: false }, slips: [{ kind: "alg", stage: "oll", ms: 2400, case: "OLL 16", at: MIDDLE }] } : r.oll.case === "OLL 16" ? { ...r, oll: { ...r.oll, case: "OLL 1" } } : r));
  const dayAfter = (n: number) => new Date(newest + n * DAY).toISOString().slice(0, 10);
  const findings = findingsOf(planted, 12);
  const input = (past: StoredPlan[], n: number): PlanInput => ({ day: dayAfter(n), minutes: 30, level: 12, rows: planted, gap: gapOf(planted, 12), findings, history: past, solves: planted.length, minSolves: MIN_GAP });
  const did = (n: number, well: boolean): StoredPlan => ({ day: dayAfter(n), minutes: 30, level: 12, blocks: [{ skill: "fix:oll:OLL 16", startedAt: newest + n * DAY, done: 15, target: 15, need: 13, passed: well ? 14 : 3 } as unknown as StoredBlock] });
  const small = (past: StoredPlan[], n: number) => smallOf(input(past, n)).map((s) => s.skill);

  test("its five minutes, with what is wrong and what is right", () => {
    const block = makePlan(input([], 1)).blocks.find((b) => b.skill === "fix:oll:OLL 16")!;
    expect(block.why).toContain("you turned U R U' R' after r U r'. It is R U R' U'.");
  });
  test("until it went well on two days: the case itself may not come up for weeks", () => {
    expect(small([did(2, true)], 4)).toContain("fix:oll:OLL 16");
    expect(small([did(2, true), did(3, false)], 5)).toContain("fix:oll:OLL 16");
    expect(small([did(2, true), did(4, true)], 6)).not.toContain("fix:oll:OLL 16");
  });
});
