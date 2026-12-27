/**
 * Does the plan notice that a weakness is gone, and that a drill does nothing
 * (docs/coach/07-simulated-learners.md, "Does it notice improvement")?
 *
 *   bun scripts/coach-sim.ts [from] [to] [days]
 *
 * `from`, `to`: seeds; one JSON line a result. All other questions to the
 * coach: scripts/coach-check.ts. DEV ONLY.
 */
import "../src/testSetup";
import type { SkillId } from "../src/logic/coach/types";
import { run } from "../src/testing/coachRun";
import { type HumanSkills, humanAt, person, weightOf } from "../src/testing/human";
import { learner, ratesOf } from "../src/testing/learner";
import { SLOTS, rng } from "../src/testing/madeSolve";

const [from = 1, to = 2, days = 56] = process.argv.slice(2).map(Number);

/** A weakness: the skills that carry it, the drills that are right for it, and their kinds. */
interface Weakness {
  skills: string[];
  right: (skill: SkillId) => boolean;
  family: string[];
}
const WEAK: Record<string, Weakness> = {
  "cross stop": { skills: ["cross-stop"], right: (s) => s === "cross", family: ["cross"] },
  "first pair": { skills: ["first-pair"], right: (s) => s.startsWith("first-"), family: ["first-pair", "first-corner", "first-edge"] },
  "between pairs": { skills: SLOTS.map((s) => `look:${s}`), right: (s) => s === "lookahead" || s === "two-pairs", family: ["lookahead", "two-pairs"] },
  "seeing OLL, PLL": { skills: ["see:oll", "see:pll"], right: (s) => s.startsWith("recog:") || s === "ll-flow", family: ["recog", "ll-flow"] },
  "F2L turning": { skills: ["turn:f2l"], right: (s) => s === "slots:all", family: ["slots"] },
};
const KINDS = ["cross", "first-pair", "first-corner", "first-edge", "two-pairs", "lookahead", "slots", "drill", "fix", "recog", "ll-flow", "alike", "last-turn", "clean"];
const SIZE_MS = 1300;
const GONE_MS = 300;

function longestRun(xs: readonly boolean[]): number {
  let now = 0;
  let max = 0;
  for (const x of xs) max = Math.max(max, (now = x ? now + 1 : 0));
  return max;
}

for (let seed = from; seed <= to; seed++)
  for (const [name, w] of Object.entries(WEAK))
    for (const works of [true, false]) {
      const base = person(humanAt(15_000), rng(seed), 0.12);
      const skills: HumanSkills = { ...base };
      for (const k of w.skills) skills[k] = (skills[k] ?? 0) + SIZE_MS / w.skills.length / weightOf(k, base);
      const fits = Object.fromEntries(KINDS.map((f) => [f, w.family.includes(f) && !works ? 0 : 1]));
      const l = learner(skills, { ...ratesOf(rng(1)), solve: 0.0001, drill: 0.015, forget: 0.02, fits });
      const extra = () => w.skills.reduce((a, k) => a + (l.skills[k] - base[k]) * weightOf(k, base), 0);
      const left: number[] = [];
      const { log } = run(l, rng(seed + 9000), { days, policy: "coach", onDay: () => void left.push(Math.round(extra())) });
      const on = log.map((e) => !!e.focus && w.right(e.focus));
      const gone = left.findIndex((x) => x < GONE_MS);
      console.log(JSON.stringify({ seed, name, works, daysOnIt: on.filter(Boolean).length, longest: longestRun(on), firstOn: on.indexOf(true), gone, after: gone < 0 ? null : on.slice(gone).filter(Boolean).length, left: left.at(-1), focus: log.map((e) => e.focus) }));
    }
