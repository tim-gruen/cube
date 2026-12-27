import { expect, test } from "bun:test";
import "../../testSetup";
import { syntheticHistory } from "../../testing/syntheticHistory";
import { computeFacts } from "../insights/facts";
import { findingsOf } from "./findings";
import { gapOf } from "./goal";
import { type PlanInput, draftBlock, makePlan } from "./plan";
import { type Practised, bestChange, changeText, holds, numbersText, practised, weeksText } from "./review";
import { mainRows, rowOf } from "./rows";
import { drillOf } from "./session";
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
  "what the solver said stopped them picks the exercise for a week",
  () => {
    const told = (day: string) => made("first-pair", day, { session: { startedAt: 1, asked: "x", answer: { skill: "first-pair", id: "hands" } } });
    expect(focus([told(dayBefore(1))])).toMatchObject({ skill: "slots:all", how: { id: "f2l-speed" }, why: 'You said: "I knew it, but my hands were not ready."' });
    expect(focus([told(dayBefore(9))]).skill).toBe("first-pair");
  },
  SLOW
);

test(
  "nothing changes: the exercise gets smaller, then something else has its turn, and both are said",
  () => {
    const stuck = { stuck: ["first-pair" as const] };
    const usual = focus(run("first-pair", 6, 1));
    const easier = focus(run("first-pair", 6, 1), stuck);
    expect(easier).toMatchObject({ skill: "first-pair", how: { id: "first-pair", easier: true } });
    expect(easier.intro).toBe("6 days on the first pair, and no clear change yet. We make it smaller: shorter crosses, and you follow one corner only. Its edge can wait.");
    expect((easier.spec as { level: number }).level).toBe((usual.spec as { level: number }).level - 1);
    const small = (n: number) => run("first-pair", n, 1).map((p) => ({ ...p, blocks: p.blocks.map((b) => ({ ...b, how: { id: "first-pair" as const, easier: true as const } })) }));
    expect(focus([...run("first-pair", 8, 4), ...small(3)], stuck).skill).toBe("first-pair");
    const next = focus([...run("first-pair", 8, 5), ...small(4)], stuck);
    expect(next.skill).not.toBe("first-pair");
    expect(next.intro).toBe("No clear change on the first pair. We leave it for a week and take something else.");
  },
  SLOW
);

test("a success leads, and says when it is enough; today's solves are only numbers", () => {
  const now = Date.parse(TODAY);
  const p = { skill: "first-pair", name: "Wait before the first pair", since: now - 9 * DAY, last: now - DAY, later: null, days: 6, passed: 4, before: 1480, after: 480, nBefore: 60, nAfter: 60, change: { diff: -1000, lo: -1100, hi: -900, p: 0 }, verdict: "faster", restMs: 0 } as Practised;
  expect(changeText(p, 12)).toBe("The wait before the first pair is down from 1.8 to 0.8 s.");
  expect(changeText({ ...p, after: 200 }, 12)).toBe("The wait before the first pair is down from 1.8 to 0.5 s. That is enough for sub-12.");
  const noise = { ...p, skill: "slots:all", last: now, verdict: "noise" } as Practised;
  expect(bestChange([noise, p], now)).toBe(p);
  expect(bestChange([noise], now)).toBeNull();
  const solve = (look: number) => ({ pairs: [{ ok: true, look }] }) as unknown as CoachRow;
  expect(numbersText("first-pair", Array(10).fill(solve(1400)), Array(30).fill(solve(1500)))).toBe("In today's solves the wait before the first pair was 1.7 s on average, in the week before 1.8 s.");
  expect(numbersText("first-pair", Array(5).fill(solve(1400)), Array(30).fill(solve(1500)))).toBe("");
});

const around = (ms: number, n: number) => Array.from({ length: n }, (_, i) => ms + 60 * Math.sin(i * 12.9898));
test("holds: better and still so; half of it lost; too few solves to say", () => {
  expect(holds(around(900, 60), around(600, 60), around(620, 40))).toBe("held");
  expect(holds(around(900, 60), around(600, 60), around(820, 40))).toBe("slipped");
  expect(holds(around(900, 60), around(600, 60), around(820, 10))).toBe("open");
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
  const p: Practised = { skill: "recog:pll", name: "Seeing the PLL", since: now - DAY, last: now - DAY, later: null, days: 1, passed: 1, before: 900, after: 850, nBefore: 40, nAfter: 9, change: null, verdict: "wait", restMs: null };
  expect(weeksText(p)).toBe("One day on seeing the PLL: 6 more timed solves with it, then you see here whether it helped.");
  expect(weeksText({ ...p, skill: "drill:pll:T", name: "T perm", verdict: "noise", nAfter: 40 })).toBe("One day on T perm: it was 0.9 s and is 0.8 s. No clear change yet.");
});
