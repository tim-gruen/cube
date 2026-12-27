/**
 * The real coach in front of a made-up solver, day after day: solves in, plan
 * out, practise what it says, again. Everything the coach does here is the
 * app's own code (facts, rows, gap, findings, F2L patterns, plan, counting),
 * wired as services/coachPlan wires it; only the solver is made up. DEV ONLY.
 */

import { computeFacts } from "../logic/insights/facts";
import type { SolveFacts } from "../logic/insights/types";
import type { Level } from "../logic/insights/levels";
import { findingsOf, type Finding } from "../logic/coach/findings";
import { type Gap, MIN_GAP, dayOf, gapOf } from "../logic/coach/goal";
import { makePlan, tuned } from "../logic/coach/plan";
import { type CoachAttempt, countBlock, isPassed } from "../logic/coach/progress";
import { lookBack } from "../logic/coach/review";
import { mainRows, rowOf } from "../logic/coach/rows";
import { drillOf } from "../logic/coach/session";
import { type CoachRow, type PlanMinutes, type SkillId, type StoredBlock, type StoredPlan, isSlowSet, isSolves } from "../logic/coach/types";
import { type Report, patterns } from "../logic/f2lPatterns/patterns";
import { type F2lRow, rawOfSolve, rowOf as f2lRowOf } from "../logic/f2lPatterns/rows";
import { type Step, nextStep, stepOf } from "../logic/lookahead/steps";
import { knownWays } from "../services/f2lPatterns";
import { levelFor } from "../services/coachPlan";
import { humanSolve } from "./human";
import { type Learner, MENU, drillFor, gainOf, leftOver, night, solveOnce, trainedBy, triesFor } from "./learner";
import type { Rng } from "./madeSolve";

const DAY = 86_400_000;
export const START = Date.UTC(2026, 5, 1, 9);
/** Solves kept for the coach: its longest window. */
const KEEP = 500;

/** What the app has saved by now, newest first. */
export interface Saved {
  rows: CoachRow[];
  facts: SolveFacts[];
  f2l: F2lRow[];
  attempts: CoachAttempt[];
  plans: StoredPlan[];
}
export const nothingSaved = (): Saved => ({ rows: [], facts: [], f2l: [], attempts: [], plans: [] });

export interface View {
  gap: Gap | null;
  findings: Finding[];
  f2l: Report;
  level: Level;
}
/** What the coach makes of it, as services/coachPlan `build` does. */
export function look(saved: Saved): View {
  const rows = mainRows(saved.rows);
  const average = rows.slice(0, 50).reduce((a, x) => a + x.ms, 0) / Math.max(1, Math.min(50, rows.length));
  const level = levelFor(null, rows.length ? average : null);
  const gap = gapOf(rows, level);
  const f2l = patterns(saved.f2l);
  return { gap, level, f2l, findings: gap ? findingsOf(rows, level, f2l) : [] };
}
export const planOf = (saved: Saved, v: View, now: number, minutes: PlanMinutes = 30, step: Step = "find"): StoredPlan =>
  makePlan({ day: dayOf(now), minutes, level: v.level, rows: mainRows(saved.rows), gap: v.gap, findings: v.findings, f2l: v.f2l, ...lookBack(saved.plans, saved.rows, now), history: saved.plans, attempts: saved.attempts, step, solves: saved.rows.length, minSolves: MIN_GAP });

/** One more timed solve, read as the app reads it. */
export function addSolve(saved: Saved, l: Learner, r: Rng, at: { n: number; endedAt: number; inSitting: number; dayForm: number }): CoachRow | null {
  const rec = humanSolve(l.skills, r, { id: `made-${at.n}`, sessionId: "human", ...at }, l.nature);
  const facts = computeFacts(rec, undefined, null);
  const row = facts && rowOf(facts, rec);
  if (!facts || !row) return null;
  const raw = rawOfSolve(rec, rec.cfop, null);
  const f2l = raw && f2lRowOf(raw, knownWays());
  saved.rows = [row, ...saved.rows].slice(0, KEEP);
  saved.facts = [facts, ...saved.facts].slice(0, 60);
  if (f2l) saved.f2l = [f2l, ...saved.f2l].slice(0, KEEP);
  return row;
}

/** What to drill today and in how many minutes; the rest of the time is solves. */
export type Policy = "coach" | "solves" | "random" | "gap" | "oracle";
export interface DayLog {
  day: number;
  focus: SkillId | null;
  block: StoredBlock | null;
  passed: boolean | null;
  /** The timed solves after it. */
  after: StoredBlock | null;
  /** ms a solve over the learner's floors, in the morning. */
  left: number;
  /** ms a solve a minute of today's drill wins, and of the best one there is. */
  gain: number;
  best: number;
  bestSkill: SkillId | null;
  view: View | null;
}
export interface RunOptions {
  days: number;
  policy: Policy;
  /** Solves before the first plan. */
  before?: number;
  perDay?: number;
  onDay?: (log: DayLog, saved: Saved, l: Learner) => void;
}

const MINUTES = 30;
const PER_SOLVE = 0.85;
const STAGE_DRILL: Record<string, SkillId> = { cross: "cross", f2l: "lookahead", oll: "recog:oll", pll: "recog:pll" };

export function run(l: Learner, r: Rng, o: RunOptions): { log: DayLog[]; saved: Saved } {
  const saved = nothingSaved();
  const reads = o.policy === "coach" || o.policy === "gap";
  const perDay = o.perDay ?? 15;
  let n = 0;
  // of the lookahead drill (services/lookaheadTry)
  let step: Step = "find";
  let stepSince = 0;
  const sit = (day: number, count: number, from: number, focus: SkillId | null, learns = true): CoachRow[] => {
    const dayForm = 1 + r.normal() * 0.02;
    const out: CoachRow[] = [];
    for (let i = 0; i < count; i++) {
      if (reads) {
        const row = addSolve(saved, l, r, { n: n++, endedAt: from + (i + 1) * 50_000, inSitting: i, dayForm: dayForm * (i < 5 ? 1.02 : 1) });
        if (row) out.push(row);
      }
      if (learns) solveOnce(l, focus);
    }
    return out;
  };
  const before = o.before ?? 60;
  const firstDays = Math.ceil(before / perDay);
  // the solves before the coach was asked: no learning, so that all policies begin alike
  if (reads) for (let d = 0; d < firstDays; d++) sit(d, Math.min(perDay, before - d * perDay), START + (d - firstDays) * DAY, null, false);

  const log: DayLog[] = [];
  for (let d = 0; d < o.days; d++) {
    const now = START + d * DAY;
    const left = leftOver(l);
    const ranked = MENU.map((s) => ({ s, gain: gainOf(l, s) })).sort((a, b) => b.gain - a.gain);
    let focus: SkillId | null = null;
    let block: StoredBlock | null = null;
    let after: StoredBlock | null = null;
    let view: View | null = null;
    let minutes = 11;
    let count = 15;
    if (o.policy === "coach") {
      view = look(saved);
      const plan = planOf(saved, view, now, MINUTES, step);
      block = drillOf(plan) ?? null;
      const slowly = plan.blocks.find(isSlowSet);
      // of slow ones and those at full speed the second: those count
      after = plan.blocks.filter((b) => isSolves(b.skill)).at(-1) ?? null;
      focus = block?.skill ?? null;
      minutes = 0;
      count = after?.target ?? 0;
      let at = now;
      // the day's drill, a test of an older one, five minutes of one algorithm: all but the solves
      for (const b of plan.blocks.filter((x) => !isSolves(x.skill))) {
        b.startedAt = at;
        const { attempts, drill } = triesFor(b, l.skills, r, at);
        saved.attempts = [...saved.attempts, ...attempts].slice(-2000);
        // the first tries of an algorithm set its mark (services/coachPlan recount)
        Object.assign(b, tuned(b, drill));
        // a drill of solves (none with a mistake): ordinary ones, that count for the coach as well
        const rows = b.spec.type === "solves" ? sit(d, b.target, at, null, false) : [];
        Object.assign(b, countBlock(b, { attempts, solves: rows.map((row) => ({ at: row.at, row })), drill: () => drill }));
        if (b.spec.type === "lookahead" && b.spec.step === step) {
          const move = nextStep(step, saved.attempts.flatMap((a) => (a.type === "lookahead" && stepOf(a) === step && a.endedAt >= stepSince ? [{ at: a.endedAt, passed: !!a.passed }] : [])));
          if (move.why) [step, stepSince] = [move.step, at + b.minutes * 60_000];
        }
        drillFor(l, b.skill, b.minutes);
        minutes += b.minutes;
        at += b.minutes * 60_000;
      }
      // slow on purpose: practice, and no solve of the history
      for (let i = 0; i < (slowly?.target ?? 0); i++) solveOnce(l, focus);
      if (slowly) {
        minutes += slowly.minutes;
        at += slowly.minutes * 60_000;
      }
      // the rest of the half hour goes into solves as well: everybody has the same time
      count = Math.max(count, Math.round((MINUTES - minutes) / PER_SOLVE));
      const rows = sit(d, count, at, after?.spec.type === "solves" ? trainedBy(after.spec.mark, focus) : null);
      if (after) {
        after.startedAt = at;
        Object.assign(after, countBlock(after, { attempts: [], solves: rows.map((row) => ({ at: row.at, row })) }));
      }
      saved.plans = [...saved.plans, plan].slice(-60);
    } else {
      if (o.policy === "oracle") focus = ranked[0].s;
      if (o.policy === "random") {
        // any kind of drill, then one of that kind: else it would be single cases nine times in ten
        const kind = r.pick([...new Set(MENU.map(kindOf))]);
        focus = r.pick(MENU.filter((s) => kindOf(s) === kind));
      }
      if (o.policy === "gap") {
        const stage = look(saved).gap?.stages.slice().sort((a, b) => b.overMs - a.overMs)[0];
        focus = stage ? STAGE_DRILL[stage.id] : "cross";
      }
      if (!focus) minutes = 0;
      else drillFor(l, focus, minutes);
      count = Math.round((MINUTES - minutes) / PER_SOLVE);
      // the other policies' solves ask for the drill's thing where there is a mark for it
      sit(d, count, now + minutes * 60_000, focus && /^(cross|first-|two-pairs|lookahead|recog|ll-flow)/.test(focus) ? focus : null);
    }
    const gain = focus ? (ranked.find((x) => x.s === focus)?.gain ?? gainOf(l, focus)) : 0;
    const entry: DayLog = { day: d, focus, block, passed: block && isPassed(block), after, left, gain, best: ranked[0].gain, bestSkill: ranked[0].s, view };
    log.push(entry);
    o.onDay?.(entry, saved, l);
    night(l);
  }
  return { log, saved };
}
const kindOf = (s: SkillId) => (s.startsWith("drill:") ? s.slice(0, 9) : s);
