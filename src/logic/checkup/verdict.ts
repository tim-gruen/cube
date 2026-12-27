/**
 * What a check-up says: hand or eye, then which part of seeing, and what to
 * practise. Measured in seconds over what the goal leaves for it, the same
 * yardstick as the coach's.
 *
 * A limit is named only when it is ahead by more than chance would do in one
 * check-up out of twenty (SURE); else "not clear yet", which is an answer.
 *
 * Pure.
 */

import { caseCosts } from "../coach/findings";
import { mean } from "../coach/stats";
import type { CoachRow } from "../coach/types";
import { LEVEL_PARTS, type Level } from "../insights/levels";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import type { PracticeRef } from "../practice/howTo";
import { type Measured, goalsFor, lookSays, measure } from "./measure";
import { caseKeys } from "./tasks";
import { type Checkup, type Estimate, type Limit, type Run, SKILLS, type Skill } from "./types";

/** Standard errors one has to be ahead: 95 %, one side. */
const SURE = 1.64;
/** Two check-ups have to differ by this many: 95 %, both sides. */
const CHANGED = 1.96;
/** … for a skill nobody asked about: three questions at once. */
const CHANGED_ANY = 2.4;
/** Less than this over the goal, all in all: there. */
const THERE_MS = 300;

const SEEING: readonly Skill[] = ["plan", "pairs", "last"];
export const over = (e: Estimate) => e.ms - e.goalMs;

const sumOver = (m: Pick<Measured, "skills">, skills: readonly Skill[]) => skills.reduce((a, s) => a + over(m.skills[s]), 0);
/**
 * The F2Ls were still getting faster at the end, so something was still being
 * found, and it is counted as slow hands. As much again as they gained last is
 * taken off the hands and given to the eyes: is it still the hands?
 */
const stillLearning = (m: Measured) => (sumOver(m, ["hands"]) - sumOver(m, SEEING) - 2 * m.facts.f2l.learningMs) / m.gapSe(["hands"], SEEING) < SURE;

export function limitOf(m: Measured): Limit {
  const all = (skills: readonly Skill[]) => sumOver(m, skills);
  if (all(SKILLS) <= THERE_MS) return "none";
  const ahead = (a: readonly Skill[], b: readonly Skill[]) => (all(a) - all(b)) / m.gapSe(a, b);
  const eye = ahead(SEEING, ["hands"]);
  if (eye <= -SURE) return stillLearning(m) ? null : "hands";
  if (eye < SURE) return null;
  const [top, second] = [...SEEING].sort((a, b) => over(m.skills[b]) - over(m.skills[a]));
  // "pairs, not your hands" has to hold for the pairs alone, not only for all of seeing
  return ahead([top], [second]) >= SURE && ahead([top], ["hands"]) >= SURE ? top : "eyes";
}

/** The largest part of seeing: what to begin with when it is not clear which. */
export const largestSeeing = (skills: Checkup["skills"]): Skill => [...SEEING].sort((a, b) => over(skills[b]) - over(skills[a]))[0];

/** What to practise for it; null: nothing speaks for one thing. */
export function practiceFor(limit: Limit, m: Pick<Measured, "skills" | "facts">, rows: readonly CoachRow[], level: Level, look: ReturnType<typeof lookSays> = null): PracticeRef | null {
  const p = LEVEL_PARTS[level];
  if (limit === null || limit === "none") return null;
  const what = limit === "eyes" ? largestSeeing(m.skills) : limit;
  if (what === "pairs") return { id: "f2l-pauses" };
  if (what === "plan") {
    // a plan that is lost with all the time in the world comes first; else whichever of the two costs more
    const { clean, of } = m.facts.cross;
    const wait = mean(rows.map((r) => r.pairs[0]?.look ?? 0)) - p.f2lBetween / 4;
    return { id: clean * 2 < of || over(m.skills.plan) - wait > wait ? "cross-stops" : "first-pair" };
  }
  if (what === "last") {
    const late = (k: "oll" | "pll") => mean(rows.map((r) => r.parts[`${k}_recog`])) - p[`${k}Recog`];
    return { id: late("oll") <= late("pll") ? "pll-see" : look === "unknown" ? "oll-see" : "oll-before" };
  }
  const f2l = m.facts.f2l.handsMs / (p.f2lTurn - TURN_ALLOWANCE_MS);
  const last = m.facts.last.turnMs / (p.ollExec + p.pllExec);
  if (f2l >= last) return { id: "f2l-speed" };
  const dearest = (["oll", "pll"] as const).flatMap((k) => caseCosts(rows, k, level).filter((c) => c.n >= 3)).sort((a, b) => b.costMs - a.costMs)[0];
  return dearest ? { id: "case-slow", kind: dearest.kind, name: dearest.name } : { id: "f2l-speed" };
}

/** `rows`: solvesFor. */
export function checkupOf(run: Run, rows: readonly CoachRow[], level: Level, now: number): Checkup {
  const m = measure(run.trials, rows, level);
  const limit = limitOf(m);
  return { id: run.id, at: now, level, solves: m.solves, from: Math.min(...rows.map((r) => r.at)), skills: m.skills, limit, how: practiceFor(limit, m, rows, level, lookSays(run.trials)), facts: m.facts, trials: run.trials, cases: caseKeys(run) };
}

/** What a check-up is sure enough of to settle between two exercises of the coach (logic/coach/plan). */
export interface Says {
  /** see: the hands can do the F2L, looking ahead is what is missing. turn: the turning of the F2L itself is slow. */
  f2l: "see" | "turn" | null;
  look: ReturnType<typeof lookSays>;
  /** The sentence with the numbers, for `f2l`. */
  why: string;
}
export const saysOf = (c: Checkup, why: string): Says => ({
  f2l: c.limit === "pairs" ? "see" : c.limit === "hands" && c.how?.id === "f2l-speed" ? "turn" : null,
  look: lookSays(c.trials),
  why,
});

export interface Changed {
  skill: Skill;
  fromMs: number;
  toMs: number;
  /** null: within what chance does. */
  way: "better" | "worse" | null;
  /** Smaller changes than this cannot be seen. */
  seenFromMs: number;
}
/**
 * Against the one before: first what was the limit then, for that is what was
 * practised. Another skill only when it moved clearly and that one did not.
 * No drill of the site is in the test, so what is better here has carried over.
 * Null: the solves are partly the same ones (too few new ones since). Faster
 * hands against old solves would look like slower eyes.
 */
export function comparedWith(now: Checkup, before: Checkup): Changed | null {
  if (now.from !== undefined && now.from <= before.at) return null;
  const of = (skill: Skill, sure: number): Changed => {
    const [a, b] = [before.skills[skill], now.skills[skill]];
    const seenFromMs = sure * Math.hypot(a.se, b.se);
    const diff = b.ms - a.ms;
    return { skill, fromMs: a.ms, toMs: b.ms, seenFromMs, way: diff <= -seenFromMs ? "better" : diff >= seenFromMs ? "worse" : null };
  };
  const was = before.limit === "eyes" ? largestSeeing(before.skills) : before.limit;
  const asked = was && was !== "none" ? of(was, CHANGED) : null;
  if (asked?.way) return asked;
  const others = SKILLS.map((s) => of(s, CHANGED_ANY)).sort((a, b) => Math.abs(b.toMs - b.fromMs) / b.seenFromMs - Math.abs(a.toMs - a.fromMs) / a.seenFromMs);
  return others[0].way ? others[0] : (asked ?? others[0]);
}

/** Older than this it is worth doing again. */
export const AGAIN_DAYS = 14;
/** The coach goes by one no older than this. */
export const HOLDS_DAYS = 28;
export const daysSince = (at: number, now: number) => Math.floor((now - at) / 86_400_000);
export { goalsFor };
