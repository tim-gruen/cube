/**
 * The coach against made-up solvers whose real weaknesses are known
 * (docs/coach/07-simulated-learners.md):
 *
 *   bun scripts/coach-sim.ts neutral [from] [to]   solvers without a weakness: what is claimed all the same
 *   bun scripts/coach-sim.ts planted [from] [to]   one weakness of known size: is it named, and after how many solves
 *   bun scripts/coach-sim.ts weeks   [from] [to] [days] [policies]   learners who do what the plan says, next to simpler plans
 *   bun scripts/coach-sim.ts follow  [from] [to] [days]   a weakness that goes, and one its drill does nothing for
 *
 * `from`, `to`: seeds, so that several can run side by side; one JSON line a
 * result goes to stdout. A seed gives the same result every time. Slow (some
 * 20 to 40 ms a solve): never part of the tests. DEV ONLY.
 */
import "../src/testSetup";
import { countTopics } from "../src/logic/solveFeedback/patterns";
import { mainRows } from "../src/logic/coach/rows";
import { dayOf } from "../src/logic/coach/goal";
import { practised } from "../src/logic/coach/review";
import { type SkillId, isSolves } from "../src/logic/coach/types";
import { START, type Policy, addSolve, look, nothingSaved, planOf, run } from "../src/testing/coachRun";
import { type HumanSkills, humanAt, person, weightOf } from "../src/testing/human";
import { learner, leftOver, ratesOf, triesFor } from "../src/testing/learner";
import { countBlock } from "../src/logic/coach/progress";
import { rng, SLOTS } from "../src/testing/madeSolve";

const DAY = 86_400_000;
const [study, ...args] = process.argv.slice(2);
const say = (x: object) => console.log(JSON.stringify(x));
const AVERAGES = [14_000, 16_000, 19_000];

/** A weakness: which skills carry it, and the drills that would be right for it. */
interface Plant {
  skills: string[];
  right: (skill: string, why: string) => boolean;
}
const HARD = ["F", "Na", "V", "Y", "Gc", "Ra"];
export const PLANTS: Record<string, Plant> = {
  "cross stop": { skills: ["cross-stop"], right: (s) => s === "cross" },
  "cross moves": { skills: ["cross-moves"], right: (s) => s === "cross" },
  "first pair": { skills: ["first-pair"], right: (s) => s === "first-pair" },
  "between pairs": { skills: SLOTS.map((s) => `look:${s}`), right: (s) => s === "lookahead" || s === "two-pairs" },
  "one slot": { skills: ["look:BL"], right: (s, why) => (s.startsWith("slots:") && s.includes("BL")) || (s === "lookahead" && /back left|back slots/.test(why)) },
  "inside pairs": { skills: ["inside"], right: (s) => s === "slots:moves" || s === "slots:all" || s.startsWith("drill:f2l") },
  // made as turns that lead nowhere before the pair: said as that it is said rightly
  "pair choice": { skills: ["choice"], right: (s, why) => s === "slots:moves" || /turns for nothing/.test(why) },
  "F2L turning": { skills: ["turn:f2l"], right: (s) => s === "slots:all" },
  "seeing OLL, PLL": { skills: ["see:oll", "see:pll"], right: (s) => s.startsWith("recog:") },
  "six PLLs": { skills: HARD.map((c) => `pll:${c}`), right: (s) => HARD.some((c) => s === `drill:pll:${c}`) },
  "last U turn": { skills: ["last-u"], right: (s) => s === "last-turn" },
  "mistakes": { skills: ["slips", "big"], right: (_s, why) => /^Mistakes cost/.test(why) || /go badly wrong/.test(why) },
};
/** `ms` a solve more, over its skills in equal parts. */
export function plant(s: HumanSkills, p: Plant, ms: number): HumanSkills {
  const out = { ...s };
  for (const k of p.skills) out[k] = (out[k] ?? 0) + ms / p.skills.length / weightOf(k, s);
  return out;
}

/** 400 solves at 15 a day, with a plan every day that is followed; nothing is learned. */
function watch(skills: HumanSkills, seed: number, days: number, each: (d: number, n: number, v: ReturnType<typeof look>, focus: { skill: SkillId; part: string | null; why: string } | null, saved: ReturnType<typeof nothingSaved>) => void) {
  const r = rng(seed * 7919 + 13);
  const l = learner(skills, ratesOf(rng(1)));
  const saved = nothingSaved();
  let n = 0;
  for (let d = 0; d < days; d++) {
    const now = START + d * DAY;
    const form = 1 + r.normal() * 0.02;
    if (saved.rows.length >= 25) {
      const v = look(saved);
      const plan = planOf(saved, v, dayOf(now));
      const b = plan.blocks.find((x) => !isSolves(x.skill)) ?? null;
      if (b) {
        b.startedAt = now;
        const { attempts, drill } = triesFor(b, skills, r, now);
        saved.attempts = [...saved.attempts, ...attempts];
        Object.assign(b, countBlock(b, { attempts, solves: [], drill: () => drill }));
      }
      saved.plans.push(plan);
      each(d, n, v, b && { skill: b.skill, part: b.part, why: b.why }, saved);
    }
    for (let i = 0; i < 15; i++) addSolve(saved, l, r, { n: n++, endedAt: now + 900_000 + i * 50_000, inSitting: i, dayForm: form });
  }
}

const from = Number(args[0] ?? 1);
const to = Number(args[1] ?? 5);

if (study === "neutral") {
  for (let seed = from; seed <= to; seed++) {
    const average = AVERAGES[seed % 3];
    // `cv` 0: nothing but the noise of solving and cases that are not all alike
    const skills = person(humanAt(average), rng(seed), 0);
    const topics: Record<string, number> = {};
    let looks = 0;
    watch(skills, seed, 27, (d, n, v, focus, saved) => {
      for (const c of countTopics(saved.facts)) if (c.isPattern) topics[c.topic] = (topics[c.topic] ?? 0) + 1;
      looks++;
      if ([4, 7, 14, 26].includes(d)) say({ study, seed, average, n, ms: v.gap?.averageMs, focus: focus?.skill, findings: v.findings.map((f) => f.id), titles: v.findings.map((f) => f.title), f2l: v.f2l.statements.map((s) => s.type) });
      if (d === 26) say({ study: "topics", seed, average, looks, topics, rate: Object.fromEntries(countTopics(saved.facts).map((c) => [c.topic, (c.usual ?? 0) / 12])) });
    });
  }
}

if (study === "planted") {
  for (let seed = from; seed <= to; seed++)
    for (const [name, p] of Object.entries(PLANTS))
      for (const size of [600, 1200]) {
        const average = AVERAGES[seed % 3];
        // people differ a little everywhere; the weakness stands out from that
        const skills = plant(person(humanAt(average), rng(seed), 0.12), p, size);
        const focus: (string | null)[] = [];
        const said: boolean[] = [];
        const why: string[] = [];
        let changes = 0;
        watch(skills, seed, 27, (_d, _n, v, f) => {
          const hit = !!f && p.right(f.skill, f.why);
          if (focus.length && focus.at(-1) !== (f?.skill ?? null)) changes++;
          focus.push(f?.skill ?? null);
          said.push(hit);
          why.push(f?.why ?? "");
        });
        const at = said.findIndex((_, i) => said[i] && (said[i + 1] ?? true) && (said[i + 2] ?? true));
        say({ study, seed, average, name, size, first: at < 0 ? null : 30 + at * 15, end: said.at(-1), share: said.filter(Boolean).length / said.length, changes, days: focus.length, focus, why: why.at(-1) });
      }
}

if (study === "weeks") {
  const days = Number(args[2] ?? 56);
  const policies = (args[3] ?? "solves,random,oracle,gap,coach").split(",") as Policy[];
  for (let seed = from; seed <= to; seed++) {
    const average = [14_000, 15_500, 17_500][seed % 3];
    const skills = person(humanAt(average), rng(seed), 0.45);
    for (const policy of policies) {
      const l = learner(skills, ratesOf(rng(seed + 5000)));
      const marks: object[] = [];
      let falseTold = 0;
      let told = 0;
      const clash: string[] = [];
      const { log } = run(l, rng(seed + 9000), {
        days,
        policy,
        onDay: (e, saved) => {
          if (e.block) marks.push({ skill: e.block.skill, spec: e.block.spec.type, done: e.block.done, passed: e.block.passed, need: e.block.need, target: e.block.target, max: "maxMs" in e.block.spec ? e.block.spec.maxMs : "maxWaitMs" in e.block.spec ? e.block.spec.maxWaitMs : "maxPauseMs" in e.block.spec ? e.block.spec.maxPauseMs : "max" in e.block.spec ? e.block.spec.max : 0 });
          if (e.after?.spec.type === "solves" && e.after.spec.mark !== "any") marks.push({ skill: e.after.skill, spec: "solves", done: e.after.done, passed: e.after.passed, need: e.after.need, target: e.after.target, max: e.after.spec.maxMs });
          // the Solve page's pattern against the plan of the same day
          if (policy === "coach" && e.focus && saved.facts.length > 15) {
            const top = countTopics(saved.facts).filter((c) => c.isPattern).sort((a, b) => b.count - a.count)[0];
            if (top) {
              told++;
              const stage: Record<string, RegExp> = { cross_wait: /^cross/, first_pair: /^(first-pair|two-pairs)/, oll_look: /(recog|drill|alike|fix):oll|recog/, pll_look: /(recog|drill|alike|fix):pll|recog/, alg_stop: /^(drill|fix):[op]ll/, final_auf: /^last-turn/, mistake: /^(clean|fix|alike|lookahead|slots:moves)/ };
              if (!stage[top.topic].test(e.focus)) clash.push(`${top.topic} / ${e.focus}`);
            }
          }
          if (policy === "coach" && e.day === days - 1)
            for (const p of practised(saved.plans, mainRows(saved.rows))) if (p.verdict === "slower") falseTold++;
        },
      });
      const longest = log.reduce((a, e, i) => (i && e.focus === log[i - 1].focus ? { now: a.now + 1, max: Math.max(a.max, a.now + 1) } : { now: 1, max: Math.max(a.max, 1) }), { now: 0, max: 0 }).max;
      const changes = log.filter((e, i) => i && e.focus !== log[i - 1].focus).length;
      say({ study, seed, average, policy, days, rates: l.rates, left: [log[0].left, ...[7, 14, 28, 42, 55].map((d) => log[Math.min(d, log.length - 1)].left)], end: leftOver(l), regret: log.map((e) => (e.best ? e.gain / e.best : 0)).reduce((a, b) => a + b, 0) / log.length, changes, longest, kinds: new Set(log.map((e) => e.focus)).size, focus: log.map((e) => e.focus), best: log.map((e) => e.bestSkill), marks, clash, told, slower: falseTold });
    }
  }
}

// a weakness that goes away fast, and one the drill does nothing for: does the plan notice?
if (study === "follow") {
  const days = Number(args[2] ?? 56);
  for (let seed = from; seed <= to; seed++)
    for (const name of ["cross stop", "first pair", "between pairs", "seeing OLL, PLL", "F2L turning"])
      for (const works of [true, false]) {
        const base = person(humanAt(15_000), rng(seed), 0.12);
        const p = PLANTS[name];
        const skills = plant(base, p, 1300);
        const family = { "cross stop": ["cross"], "first pair": ["first-pair"], "between pairs": ["lookahead", "two-pairs"], "seeing OLL, PLL": ["recog"], "F2L turning": ["slots"] }[name]!;
        const rates = { solve: 0.0001, drill: 0.015, forget: 0.02, fits: Object.fromEntries(["cross", "first-pair", "two-pairs", "lookahead", "slots", "drill", "fix", "recog", "alike", "last-turn", "clean"].map((f) => [f, family.includes(f) && !works ? 0 : 1])) };
        const l = learner(skills, rates);
        const extra = () => p.skills.reduce((a, k) => a + (l.skills[k] - base[k]) * weightOf(k, base), 0);
        const left: number[] = [];
        const { log } = run(l, rng(seed + 9000), { days, policy: "coach", onDay: () => void left.push(Math.round(extra())) });
        const on = log.map((e) => !!e.focus && p.right(e.focus, e.block?.why ?? ""));
        say({ study, seed, name, works, onIt: on.filter(Boolean).length, longest: longestRun(on), firstOn: on.indexOf(true), gone: left.findIndex((x) => x < 300), after: left.findIndex((x) => x < 300) < 0 ? null : on.slice(left.findIndex((x) => x < 300)).filter(Boolean).length, left: left.at(-1), focus: log.map((e) => e.focus) });
      }
}
function longestRun(xs: readonly boolean[]): number {
  let now = 0;
  let max = 0;
  for (const x of xs) max = Math.max(max, (now = x ? now + 1 : 0));
  return max;
}
