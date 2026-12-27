import { expect, test } from "bun:test";
import "../../testSetup";
import { syntheticHistory } from "../../testing/syntheticHistory";
import { computeFacts } from "../insights/facts";
import { findingsOf } from "./findings";
import { type Gap, gapOf } from "./goal";
import { type PlanInput, draftBlock, makePlan } from "./plan";
import { type Practised, bestChange, changeText, holds, practised, weeksText } from "./review";
import { mainRows, rowOf } from "./rows";
import { drillOf } from "./session";
import { clearly, compare } from "./stats";
import type { CoachRow, SkillId, StoredPlan } from "./types";

const SLOW = 120_000;
const DAY = 86_400_000;
const h = syntheticHistory({ seed: 3, plants: { firstPairMs: 900 } });
const rows = mainRows(h.solves.map((s) => rowOf(computeFacts(s, undefined, h.spans.get(s.id) ?? null)!, s)!));
const TODAY = "2026-12-27";
const dayBefore = (n: number) => new Date(Date.parse(TODAY) - n * DAY).toISOString().slice(0, 10);
const made = (skill: SkillId, day: string, x: Partial<StoredPlan> = {}): StoredPlan => ({
  day,
  minutes: 30,
  level: 12,
  blocks: [{ ...draftBlock(skill, { rows, level: 12, history: [] }, true), id: `${day}-${skill}`, skill, part: null, why: "", startedAt: Date.parse(day), lastAt: Date.parse(day) + 1, done: 12, passed: 8 }],
  ...x,
});
const input = (history: StoredPlan[], x: Partial<PlanInput> = {}): PlanInput => ({ day: TODAY, minutes: 30, level: 12, rows, gap: gapOf(rows, 12), findings: findingsOf(rows, 12), history, solves: rows.length, minSolves: 50, ...x });
const focus = (history: StoredPlan[], x: Partial<PlanInput> = {}) => drillOf(makePlan(input(history, x)))!;
const run = (skill: SkillId, from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => made(skill, dayBefore(from - i)));

test(
  "a weakness is the focus for up to two weeks, rests for one, and comes back",
  () => {
    expect(focus([]).skill).toBe("first-pair");
    expect(focus(run("first-pair", 9, 1)).skill).toBe("first-pair");
    // two weeks without a hundred solves cannot say whether it helped
    expect(focus(run("first-pair", 14, 1), { rows: rows.filter((r) => r.at < Date.parse(dayBefore(14))) }).skill).toBe("first-pair");
    // two weeks: something else, also a few days on
    const other = focus(run("first-pair", 14, 1)).skill;
    expect(other).not.toBe("first-pair");
    expect(focus([...run("first-pair", 18, 4), ...run(other, 3, 1)]).skill).toBe(other);
    // rested, and still the largest by far
    expect(focus([...run("first-pair", 24, 10), ...run(other, 9, 1)]).skill).toBe("first-pair");
  },
  SLOW
);

test(
  "what slipped without the drill goes first again, and says why",
  () => {
    const f = focus([], { slipped: ["first-pair"] });
    expect(f.skill).toBe("first-pair");
    expect(f.intro).toStartWith("It got better with practice and came back without it.");
  },
  SLOW
);

test(
  "nothing changes: the exercise gets smaller, then something else has its turn, and both are said",
  () => {
    const stuck = { stuck: ["first-pair" as const] };
    const easier = focus(run("first-pair", 6, 1), stuck);
    expect(easier).toMatchObject({ skill: "first-pair", how: { id: "first-corner", easier: true }, title: "15 crosses with one corner", target: 15, need: 9, spec: { type: "cross-corner" } });
    expect(easier.intro).toBe("6 days on the first pair, and no clear change yet. We make it smaller: you follow one corner only. Its edge can wait.");
    const small = (n: number) => run("first-pair", n, 1).map((p) => ({ ...p, blocks: p.blocks.map((b) => ({ ...b, how: { id: "first-corner" as const, easier: true as const } })) }));
    expect(focus([...run("first-pair", 8, 4), ...small(3)], stuck).skill).toBe("first-pair");
    const next = focus([...run("first-pair", 8, 5), ...small(4)], stuck);
    expect(next.skill).not.toBe("first-pair");
    expect(next.intro).toBe("No clear change on the first pair. We leave it for a week and take something else.");
  },
  SLOW
);

test("a success leads, and says when it is enough", () => {
  const now = Date.parse(TODAY);
  const p = { skill: "first-pair", name: "Wait before the first pair", since: now - 9 * DAY, last: now - DAY, later: null, days: 6, passed: 4, before: 1480, after: 480, nBefore: 60, nAfter: 60, change: { diff: -1000, lo: -1100, hi: -900, p: 0 }, verdict: "faster", rest: null } as Practised;
  const chart = (f2l: number) => ({ stages: [{ id: "f2l", overMs: f2l }] }) as unknown as Gap;
  expect(changeText(p, 12, chart(0))).toBe("The wait before the first pair is down from 1.8 to 0.8 s.");
  expect(changeText({ ...p, after: 200 }, 12, chart(0))).toBe("The wait before the first pair is down from 1.8 to 0.5 s. That is enough for sub-12.");
  // never next to a chart that has the same thing over the goal
  expect(changeText({ ...p, after: 200 }, 12, chart(1700))).toBe("The wait before the first pair is down from 1.8 to 0.5 s.");
  const noise = { ...p, skill: "slots:all", last: now, verdict: "noise" } as Practised;
  expect(bestChange([noise, p], now)).toBe(p);
  expect(bestChange([noise], now)).toBeNull();
});

const around = (ms: number, n: number) => Array.from({ length: n }, (_, i) => ms + 60 * Math.sin(i * 12.9898));
test("holds: better and still so; half of it lost; too few solves to say", () => {
  expect(holds(around(900, 60), around(600, 60), around(620, 40))).toBe("held");
  expect(holds(around(900, 60), around(600, 60), around(820, 40))).toBe("slipped");
  expect(holds(around(900, 60), around(600, 60), around(820, 10))).toBe("open");
});

test("said is only what is sure enough for every evening, and disasters are cut alike on both sides", () => {
  expect([clearly(null), clearly({ diff: -90, p: 0.03 }), clearly({ diff: -90, p: 0.005 }), clearly({ diff: 90, p: 0.005 })]).toEqual([null, null, "better", "worse"]);
  // whole solves move with the day
  expect(clearly({ diff: -90, p: 0.005 }, "whole")).toBeNull();
  // a tenth of the solves is slow, before and since: nothing changed
  const some = (n: number) => Array.from({ length: n }, (_, i) => (i % 10 ? 0 : 500));
  const c = compare(some(100), some(30));
  expect([c.before, c.after, c.change!.diff]).toEqual([50, 50, 0]);
});

test("two weeks in one sentence, and whether it held", () => {
  const now = Date.parse(TODAY);
  // a wait of 0.9 s, 0.6 s from the first drill on, and what came after the last one
  const solve = (daysAgo: number, k: number, look: number) => ({ id: `${daysAgo}-${k}`, at: now - daysAgo * DAY + k * 60_000, ms: 15_000, pairs: [{ ok: true, look: look + 50 * Math.sin(k * 7 + daysAgo), slot: "FR", held: null }] }) as unknown as CoachRow;
  const days = (from: number, to: number, look: number) => Array.from({ length: from - to + 1 }, (_, i) => [0, 1, 2, 3, 4].map((k) => solve(from - i, k + 1, look))).flat();
  const plans = run("first-pair", 20, 7);
  const told = (later: number) => weeksText(practised(plans, [...days(40, 21, 900), ...days(20, 5, 600), ...days(4, 1, later)].sort((a, b) => b.at - a.at), now)[0]);
  expect(told(600)).toBe("Two weeks on the first pair: the wait went from 1.2 to 0.9 s. 7 days after the last drill it still holds.");
  expect(told(880)).toMatch(/^Two weeks on the first pair: the wait went from 1\.2 to \d\.\d s\. Without the drill it went back to 1\.2 s\.$/);
  const p: Practised = { skill: "recog:pll", name: "Seeing the PLL", since: now - DAY, last: now - DAY, later: null, days: 1, passed: 1, before: 900, after: 850, nBefore: 40, nAfter: 9, change: null, verdict: "wait", rest: null };
  expect(weeksText(p)).toBe("Day 1 on seeing the PLL. I compare after three evenings.");
  expect(weeksText({ ...p, days: 3 })).toBe("Day 3 on seeing the PLL. There are too few timed solves to compare yet.");
  expect(weeksText({ ...p, skill: "drill:pll:T", name: "T perm", verdict: "noise", nAfter: 40 })).toBe("One day on T perm: it was 0.9 s and is 0.8 s. That is too close to tell yet.");
  // "no change" only where one worth having would have shown
  expect(weeksText({ ...p, verdict: "noise", stuck: true })).toBe("One day on seeing the PLL: it was 1.2 s and is 1.1 s. No clear change yet.");
  // a name of two letters is a name too
  expect(weeksText({ ...p, skill: "alike:pll:Ja+Jb", name: "Ja or Jb perm" })).toBe("Day 1 on Ja or Jb perm. I compare after three evenings.");
  // a single case waits for itself, not for solves
  expect(weeksText({ ...p, skill: "drill:pll:T", name: "T perm", days: 5, comes: 2 })).toBe("Day 5 on T perm. It has to come up 2 more times in your solves before I can compare.");
  // what the drill was for is what is told
  const did = { ...p, verdict: "faster" as const, last: now + 12 * DAY };
  expect(weeksText({ ...did, skill: "slots:moves", how: { id: "pair-stop" }, before: 1560, after: 780 })).toBe("Two weeks on pairs without a stop: the stopping inside them went from 1.6 to 0.8 s.");
  expect(weeksText({ ...did, skill: "cross", how: { id: "cross-moves" }, before: 10.4, after: 8.9 })).toBe("Two weeks on the cross: it went from 10.4 to 8.9 turns.");
  expect(weeksText({ ...did, skill: "lookahead", how: { id: "slot-unseen", slots: ["BL"] }, before: 1050, after: 450 })).toBe("Two weeks on finding the back left pair: the wait before it went from 1.4 to 0.8 s.");
  const slow = { ...did, skill: "turns:R U R'", name: "Turning, after R U R'", how: { id: "slow-turns", sequence: ["U", "R'"] }, before: 1.41, after: 1.01 } as Practised;
  expect(weeksText(slow)).toBe("Two weeks on the turning, after R U R': its slow turns took 41 % longer than your others. Now they take as long as your others.");
  expect(changeText(slow, 12, null)).toBe("Turning, after R U R': the slow turns took 41 % longer than your others. Now they take as long as your others.");
});

test("no comparison before three evenings and fifteen solves, and no rise while finding pairs is new", () => {
  const now = Date.parse(TODAY);
  const solve = (daysAgo: number, k: number, wait: number) => ({ id: `${daysAgo}-${k}`, at: now - daysAgo * DAY + k * 60_000, ms: 15_000, pairs: [0, 1, 1, 1].map((n) => ({ ok: true, look: (n * (wait + 80 * Math.sin(k * 7 + daysAgo))) / 3 })) }) as unknown as CoachRow;
  const rowsOf = (from: number, to: number, each: number, wait: number) => Array.from({ length: from - to + 1 }, (_, i) => Array.from({ length: each }, (_, k) => solve(from - i, k + 1, wait))).flat();
  const at = (days: number, each: number, wait: number, step: "find" | "beat") => {
    const plans = run("lookahead", days, 1).map((p) => ({ ...p, blocks: p.blocks.map((b) => ({ ...b, spec: { type: "lookahead" as const, step } })) }));
    return practised(plans, [...rowsOf(days + 10, days + 1, 10, 1700), ...rowsOf(days, 1, each, wait)].sort((a, b) => b.at - a.at), now)[0];
  };
  expect(at(1, 80, 600, "beat")).toMatchObject({ verdict: "wait", change: null });
  expect(at(3, 4, 600, "beat")).toMatchObject({ verdict: "wait", change: null });
  expect(at(3, 20, 600, "beat").verdict).toBe("faster");
  expect(at(4, 20, 3400, "find")).toMatchObject({ verdict: "wait", early: true, change: null });
  expect(weeksText(at(4, 20, 3400, "find"))).toBe("Day 4 on finding the next pair. It is slow at first, and meant to be. I compare after a week.");
  expect(at(4, 20, 900, "find").verdict).toBe("faster");
  expect(at(9, 20, 3400, "find").verdict).toBe("slower");
});
