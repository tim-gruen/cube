/** The coach and the F2L patterns read the same solves: one weakness, one name, one number. */
import "../../testSetup";
import { describe, expect, test } from "bun:test";
import type { Report, Statement } from "../f2lPatterns/patterns";
import { patterns } from "../f2lPatterns/patterns";
import { efficiencyText, statementText } from "../f2lPatterns/words";
import { MIN_CASES_MS, type Finding, findingsOf } from "./findings";
import { withF2l } from "./f2lFindings";
import { gapOf } from "./goal";
import { makePlan, subjectsOf } from "./plan";
import { countBlock, shareAttempts } from "./progress";
import type { CoachAttempt } from "./progress";
import { mainRows, rowOf } from "./rows";
import { computeFacts } from "../insights/facts";
import { syntheticHistory } from "../../testing/syntheticHistory";
import type { StoredBlock } from "./types";

const rows = mainRows(syntheticHistory({ solves: 120, seed: 5, fromMs: 14900, toMs: 14900 }).solves.flatMap((s) => rowOf(computeFacts(s)!, s) ?? []).reverse());
const f = (id: string, effectMs: number, x: Partial<Finding> = {}): Finding => ({ id, part: "f2l_wait", title: id, how: null, effectMs, n: 100, of: "solves", p: 0, sure: "clear", evidence: [], skill: null, ...x });
const habit = (kind: string, cost: number, x = {}): Statement => ({ type: "habit", habit: { kind, n: 40, broke: 20, restN: 100, restBroke: 10, p: 0, cost, ...x } }) as Statement;
const waste: Statement = { type: "waste", waste: { key: "filler", inside: false, n: 30, f2ls: 60, turns: 4, p: 0, cost: 2 } };
const weak = (caseId: string, cost: number) => ({ caseId, slot: "BL", held: true, n: 9, used: 11, good: 8, over: 3, late: { n: 8, stops: 1, restN: 90, restStops: 9 }, wasted: 0, wrong: false, ways: 1, why: "long", p: 0, cost, usual: true, clean: true, example: { id: "x", src: "solve", slot: "BL" } }) as Report["weak"][number];
const report = (statements: Statement[], x: Partial<Report> = {}): Report => ({ ...patterns([]), enough: true, statements, ...x });
const ids = (fs: readonly Finding[]) => fs.map((x) => x.id);

test("a case that is only late, or in which turns are taken back, is a finding of its own and says nothing of how many turns F2L takes", () => {
  const moves = f("f2l-moves", 500, { part: "f2l_turn" });
  for (const why of ["late", "wasted"] as const) {
    const w = { ...weak("F2L 4", 0.6), why };
    const out = withF2l([moves], report([{ type: "case", weak: w }], { weak: [w] }), rows);
    expect(ids(out)).toEqual(["f2l-moves", `case-${why}:F2L 4`]);
    expect(out[1].part).toBe(why === "late" ? "f2l_wait" : "mistakes");
  }
});

test("an easier pair passed over again and again is a finding with a practice of its own", () => {
  const choice = { type: "choice", choice: { kind: "back", n: 40, passed: 20, f2ls: 60, turns: 4, wait: null, after: null, p: 0, cost: 1.3, examples: [] } } as Statement;
  const [found] = withF2l([], report([choice]), rows);
  expect(found).toMatchObject({ id: "choice", part: "f2l_turn", skill: "lookahead", n: 40, of: "pairs" });
  expect(found.how?.id).toBe("pair-choice");
});

describe("a pattern takes the place of what the coach says about the same", () => {
  test("nothing read yet: as before", () => expect(ids(withF2l([f("pair-4", 300)], null, rows))).toEqual(["pair-4"]));
  test("pairs at the back: not a slow slot and a late one", () => {
    const out = withF2l([f("part:f2l_wait", 900), f("slots:back", 400), f("oll", 100, { part: "oll_recog" })], report([habit("back", 1.5)]), rows);
    expect(ids(out)).toEqual(["late:back:", "oll"]);
    expect(out[0]).toMatchObject({ title: "Half of the pairs at the back come late. In front it is one of ten.", skill: "lookahead", effectMs: 400 });
  });
  test("the wait after the cross, turning the cube and mistakes stay the coach's, in seconds", () => {
    const own = [f("first-pair", 700), f("rotations", 500), f("mistakes", 400, { part: "mistakes" })];
    const out = withF2l(own, report([habit("order", 3, { order: 1 }), habit("turned", 3), waste]), rows);
    expect(ids(out)).toEqual(ids(own));
    for (const x of out) expect(x.evidence.length).toBe(1);
  });
  test("the beat it breaks down at says where the pauses begin, and costs what they cost", () => {
    const pace: Statement = { type: "pace", pace: { holds: 110, breaks: 120, below: { n: 30, broke: 3 }, above: { n: 30, broke: 20 }, p: 0, cost: 9 } };
    expect(withF2l([f("part:f2l_wait", 900)], report([pace]), rows)[0]).toMatchObject({ id: "late:pace", effectMs: 900 });
    expect(withF2l([], report([pace]), rows)).toEqual([]);
  });
  test("one number of turns; a case stands for it only where it is a good part of it", () => {
    const e = { solve: { f2ls: 200, used: 36, good: 30, trend: null }, drill: null };
    const moves = f("f2l-moves", 500, { part: "f2l_turn" });
    const cases = f("cases:f2l", 60, { part: "f2l_turn", cases: [{ name: "F2L 25" } as never] });
    const small = withF2l([moves, cases], report([{ type: "case", weak: weak("F2L 25", 0.3) }], { weak: [weak("F2L 25", 0.3)], efficiency: e }), rows);
    expect(small.map((x) => x.title)).toEqual([efficiencyText(e.solve)]);
    expect(small[0].evidence.join(" ")).toContain("F2L 25 takes you 11 turns, 8 are enough.");
    const big = withF2l([moves], report([{ type: "case", weak: weak("F2L 25", 4) }], { weak: [weak("F2L 25", 4)], efficiency: e }), rows);
    expect(ids(big)).toEqual(["turns:case"]);
    expect(big[0].effectMs).toBeGreaterThan(MIN_CASES_MS);
  });
  test("no two findings are trained by the same entry", () => {
    const out = withF2l(findingsOf(rows, 12), report([habit("slot", 2, { slot: "BL" }), habit("order", 2, { order: 4 }), waste]), rows);
    const hows = out.filter((x) => x.how).map((x) => JSON.stringify(x.how));
    expect(new Set(hows).size).toBe(hows.length);
  });
});

test("the main lever: the plan's drill is the pattern's, with its F2Ls and its sentence", () => {
  const r = report([habit("slot", 14, { slot: "BL" })]);
  const input = { rows, level: 12 as const, gap: gapOf(rows, 12), findings: findingsOf(rows, 12, r), f2l: r };
  const s = subjectsOf(input).find((x) => x.stage === "f2l")!;
  expect(s).toMatchObject({ skill: "lookahead", why: statementText(r.statements[0]).line, how: { id: "slot-unseen", slots: ["BL"] } });
  const plan = makePlan({ ...input, day: "2026-12-26", minutes: 30, history: [], solves: rows.length, minSolves: 30 });
  expect(plan.blocks[0]).toMatchObject({ title: "12 F2Ls with a harder back left pair", why: s.why });
});

test("one try counts for one block: two weaknesses may be trained by the same drill", () => {
  const b = (id: string, startedAt: number, target: number) => ({ id, skill: "lookahead", spec: { type: "lookahead" }, startedAt, target, need: 1, done: 0, passed: 0 }) as unknown as StoredBlock;
  const a = (endedAt: number) => ({ type: "lookahead", endedAt, passed: true }) as CoachAttempt;
  const blocks = [b("first", 0, 8), b("second", 10, 2)];
  const shared = shareAttempts(blocks, [a(1), a(11), a(12), a(13)]);
  expect(blocks.map((x) => countBlock(x, { attempts: shared.get(x.id)!, solves: [] }).done)).toEqual([2, 2]);
});

describe("stops inside the pairs lead to the exercise for where they are", () => {
  const halts = { n: 400, halts: 100, early: 70, late: 10, cases: [], casesMs: 0, p: 0 };
  const inside = f("inside", 700, { how: { id: "pair-stop" }, skill: "slots:moves" });
  test("the end of the pair: in one go, and said with the coach's own seconds", () => {
    const [x] = withF2l([inside], report([], { halts: { ...halts, where: "late", early: 10, late: 70 } }), rows);
    expect(x).toMatchObject({ id: "inside", effectMs: 700, how: { id: "pair-end" }, skill: "slots:moves" });
    expect(x.evidence[0]).toContain("70 of these stops came before the last three turns");
  });
  test("a few cases: the dearest one is learned, also where all stops together are nothing special", () => {
    const cases = [{ caseId: "F2L 4", n: 20, halts: 15, ms: 900, moreMs: 700 }];
    const out = withF2l([f("cases:f2l", 60)], report([], { halts: { ...halts, where: "cases", cases, casesMs: 300 } }), rows);
    expect(out[0]).toMatchObject({ id: "inside:cases", effectMs: 300, skill: "drill:f2l:F2L 4" });
    expect(ids(out)).toEqual(["inside:cases"]);
  });
  test("where they are is no weakness as long as they are no more than usual", () => expect(withF2l([], report([], { halts: { ...halts, where: "early" } }), rows)).toEqual([]));
  test("the dearest pause is the subject, not the one that has a name of its own", () => {
    const gap = gapOf(rows, 12)!;
    const first = f("first-pair", 200, { how: { id: "first-pair" }, skill: "first-pair" });
    const top = (findings: Finding[]) => subjectsOf({ gap, findings, rows, level: 12 }).find((s) => s.stage === "f2l")!.skill;
    expect(top([inside, first])).toBe("slots:moves");
    expect(top([{ ...first, effectMs: 900 }, inside])).toBe("first-pair");
  });
});

test("the OLL and the PLL each a little late are one weakness; one of them very late keeps its own name", () => {
  // shares of the solve time, a little different each time
  const late = (oll: number, pll: number) => findingsOf(rows.map((r, i) => ({ ...r, parts: { ...r.parts, oll_recog: r.ms * (oll + (i % 5) / 1000), pll_recog: r.ms * (pll + (i % 7) / 1000) } })), 12).filter((x) => x.id.includes("_recog"));
  expect(ids(late(0.025, 0.029))).toEqual([]);
  expect(ids(late(0.035, 0.038))).toEqual(["part:pll_recog:both"]);
  expect(ids(late(0.06, 0.029))).toEqual(["part:oll_recog"]);
});

test("what bad solves lose most in does not take the place of a finding about that part", () => {
  const how = { id: "cross-stops" } as const;
  const out = withF2l([f("disasters", 900, { part: null, how, skill: "cross" }), f("cross-pause", 600, { part: "cross", how, skill: "cross" })], null, rows);
  expect(ids(out)).toEqual(["cross-pause"]);
  expect(out[0].evidence).toEqual(["disasters"]);
});
