/** The made-up learners stay what docs/coach/07-simulated-learners.md says they are. Short: the long runs are scripts/coach-check.ts. */
import { describe, expect, test } from "bun:test";
import "../testSetup";
import { isSolves } from "../logic/coach/types";
import { mean } from "../logic/coach/stats";
import { run } from "./coachRun";
import { gapFor, humanAt, humanHistory, person, weightOf } from "./human";
import { drillFor, learner, night, solveOnce } from "./learner";
import { rng } from "./madeSolve";

const SLOW = 120_000;
const RATES = { solve: 0.0002, drill: 0.02, forget: 0.03, fits: { "first-pair": 1 } };

test(
  "the human solver is as uneven as real ones, and the same for the same seed",
  () => {
    const make = () => humanHistory({ skills: person(humanAt(19_270), rng(4), 0), solves: 120, seed: 4 });
    const solves = make();
    const gaps = solves.flatMap((s) => s.moves.slice(1).map((m, i) => m.relativeMs - s.moves[i].relativeMs)).sort((a, b) => a - b);
    const ms = solves.map((s) => s.timeMs);
    const within = (x: number, real: number, by: number) => expect(Math.abs(x / real - 1)).toBeLessThan(by);
    within(mean(ms), 19_270, 0.06);
    within(gaps[Math.floor(gaps.length / 2)], 150, 0.12);
    within(gaps[Math.floor(gaps.length * 0.9)], 538, 0.2);
    within(gaps.filter((g) => g > 300).length / solves.length, 17.2, 0.2);
    expect(make().map((s) => s.timeMs)).toEqual(ms);
    // every one a whole CFOP solve
    expect(solves.every((s) => s.cfop.some((b) => b.stage === "pll"))).toBe(true);
  },
  SLOW
);

describe("learning", () => {
  test("a wait has the mean that was asked for", () => {
    const r = rng(1);
    for (const wait of [100, 400, 1500]) {
      const m = gapFor(wait);
      const over = mean(Array.from({ length: 40_000 }, () => Math.max(0, r.spread(m, 0.65) - 300)));
      expect(Math.abs(over / wait - 1)).toBeLessThan(0.05);
    }
  });
  test("a drill trains what it is for, less and less, never past the floor; left alone some is lost", () => {
    const l = learner(humanAt(15_000), RATES);
    const at = [l.skills["first-pair"]];
    const cross = l.skills["turn:f2l"];
    for (let i = 0; i < 3; i++) (drillFor(l, "first-pair", 10), at.push(l.skills["first-pair"]));
    expect(at[0] - at[1]).toBeGreaterThan(at[2] - at[3]);
    expect(at[3]).toBeGreaterThan(l.floor["first-pair"]);
    expect(l.skills["turn:f2l"]).toBe(cross);
    night(l);
    night(l);
    expect(l.skills["first-pair"]).toBeGreaterThan(at[3]);
    expect(l.skills["first-pair"]).toBeLessThan(at[0]);
    solveOnce(l, null);
    expect(l.skills["turn:f2l"]).toBeLessThan(cross);
  });
});

test(
  "a learner with one large weakness: the coach names it, the practice helps",
  () => {
    const skills = humanAt(15_000);
    skills["first-pair"] += 1500 / weightOf("first-pair", skills);
    const l = learner(skills, RATES);
    const { log, saved } = run(l, rng(3), { days: 4, policy: "coach", before: 45 });
    expect(log.map((e) => e.focus)).toContain("first-pair");
    expect(l.skills["first-pair"]).toBeLessThan(skills["first-pair"] * 0.7);
    // the plans were counted by the app's own rules
    for (const b of saved.plans.flatMap((p) => p.blocks)) if (!isSolves(b.skill)) expect(b.done).toBe(b.target);
  },
  SLOW
);
