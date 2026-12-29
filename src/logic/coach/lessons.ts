/**
 * An OLL or PLL done with two algorithms where one would do: which cases these
 * are for this solver, and learning them, one at a time.
 *
 * What counts as not known: the solves show it was done in two steps at least
 * twice, and not in one step any of the last times. The facts find it
 * (insights/algCompare "twoLook"): one of the usual first algorithms (OLL 43 to
 * 45; T, Y or J), whole, and after it the edges are right for an OLL, the
 * corners for a PLL. A mix-up can look like that once; twice in the same case,
 * and never the one algorithm since, it does not. A listed algorithm that passes through such a
 * place is one step. An algorithm the app does not know says nothing.
 *
 * Which first: the one that comes up most often; of equally frequent ones the
 * one with the easiest algorithm. A PLL comes up three times as often as most
 * OLLs, so PLLs come first by themselves.
 *
 * Coming back: spread practice beats the same in one go (S30, 01-research).
 * The days are ours, a rule of thumb: the next day, then after 3, then after 7
 * more. A new case begins only when the one before it went well on two days.
 *
 * Pure.
 */

import { algEffort } from "../crossCoach/algEffort";
import { getDefaultVariant } from "../algGroupConfig";
import { drillCase } from "../caseStats";
import { caseInfo } from "./cases";
import { mean, winsor } from "./stats";
import type { CoachRow, SkillId, StoredPlan } from "./types";

export type Layer = "oll" | "pll";

const TWICE = 2;
/** The newest times it was seen done, one way or the other. */
const NEWEST = 3;
/** Fewer of the others done in one step say nothing about what it would take. */
const TO_COMPARE = 10;

export interface TwoStepCase {
  kind: Layer;
  name: string;
  /** Times in two steps, of the times it is known how it was done. */
  two: number;
  of: number;
  /** 0 … 1 a solve. */
  chance: number;
  /** What the second algorithm costs each time: against the solver's own others in one step. Null: too few of those. */
  savedMs: number | null;
}

/** The algorithm it is learned with: the one chosen in the case list, else the one the app shows. */
const algOf = (kind: Layer, name: string) => {
  const c = drillCase(kind, name);
  return c && getDefaultVariant(c)?.alg;
};

/** The cases this solver does not know in one step, the one to learn first at the front. `rows`: newest first. */
export function twoStepCases(rows: readonly CoachRow[]): TwoStepCase[] {
  const out: (TwoStepCase & { effort: number })[] = [];
  for (const kind of ["oll", "pll"] as const) {
    const seen = new Map<string, { steps: 1 | 2; ms: number; ok: boolean }[]>();
    for (const r of rows) {
      const u = r[kind];
      if (!u.case || !u.steps) continue;
      seen.set(u.case, [...(seen.get(u.case) ?? []), { steps: u.steps, ms: u.look + u.exec, ok: u.ok }]);
    }
    const ones = [...seen.values()].flat().filter((x) => x.steps === 1 && x.ok).map((x) => x.ms);
    const usual = ones.length >= TO_COMPARE ? mean(winsor(ones)) : null;
    for (const [name, xs] of seen) {
      const two = xs.filter((x) => x.steps === 2);
      const alg = algOf(kind, name);
      if (two.length < TWICE || xs.slice(0, NEWEST).some((x) => x.steps === 1) || !alg) continue;
      out.push({ kind, name, two: two.length, of: xs.length, chance: caseInfo(kind, name)?.chance ?? 0, savedMs: usual === null ? null : Math.max(0, mean(winsor(two.map((x) => x.ms))) - usual), effort: algEffort(alg) });
    }
  }
  return out.sort((a, b) => b.chance - a.chance || a.effort - b.effort || (a.name < b.name ? -1 : 1)).map(({ effort: _, ...c }) => c);
}

// ─── one at a time, and again ───

/** After so many good days it comes back after this many days; then it is learned. */
const AGAIN_AFTER = [1, 3, 7];
/** A new one only when the last went well on this many days. */
const SETTLED = 2;

export interface Lesson {
  kind: Layer;
  name: string;
  /** It went well on some day before: from memory at once. */
  again: boolean;
  /** Days since it was last practised. */
  since: number | null;
}
export const lessonSkill = (l: Pick<Lesson, "kind" | "name">): SkillId => `learn:${l.kind}:${l.name}`;
const daysApart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

interface Learned {
  kind: Layer;
  name: string;
  /** Days practised, and those that went well, oldest first. */
  days: string[];
  good: string[];
  lastAt: number;
}
function learned(history: readonly StoredPlan[]): Learned[] {
  const by = new Map<string, Learned>();
  for (const p of [...history].sort((a, b) => (a.day < b.day ? -1 : 1)))
    for (const b of p.blocks) {
      if (!b.skill.startsWith("learn:") || b.startedAt === null || b.done < b.target / 2) continue;
      const [, kind, ...rest] = b.skill.split(":");
      const x = by.get(b.skill) ?? { kind: kind as Layer, name: rest.join(":"), days: [], good: [], lastAt: 0 };
      if (x.days.at(-1) !== p.day) x.days.push(p.day);
      if (b.passed >= b.need && x.good.at(-1) !== p.day) x.good.push(p.day);
      x.lastAt = Math.max(x.lastAt, b.startedAt);
      by.set(b.skill, x);
    }
  return [...by.values()];
}

/** Whether this case went well on a day of practice before. */
export const wentWell = (skill: SkillId, history: readonly StoredPlan[]): boolean => learned(history).some((x) => lessonSkill(x) === skill && x.good.length > 0);

/** What to learn today; null: nothing. `history`: the days before. */
export function lessonOf(day: string, rows: readonly CoachRow[], history: readonly StoredPlan[]): Lesson | null {
  const begun = learned(history).map((x) => {
    const since = daysApart(x.days.at(-1)!, day);
    // did the solves since then show it in one step?
    const after = rows.filter((r) => r.at > x.lastAt && r[x.kind].case === x.name && r[x.kind].steps);
    const usesIt = after.length >= 2 && after.every((r) => r[x.kind].steps === 1);
    const lastWell = x.good.at(-1) === x.days.at(-1);
    const wait = lastWell ? AGAIN_AFTER[x.good.length - 1] : 1;
    return { ...x, since, done: usesIt || wait === undefined, due: since >= (wait ?? Infinity) };
  });
  const open = begun.filter((x) => !x.done);
  const due = open.filter((x) => x.due).sort((a, b) => b.since - a.since)[0];
  if (due) return { kind: due.kind, name: due.name, again: due.good.length > 0, since: due.since };
  if (open.some((x) => x.good.length < SETTLED)) return null;
  const known = new Map(begun.map((x) => [lessonSkill(x), x]));
  const next = twoStepCases(rows).find((c) => {
    const x = known.get(lessonSkill(c));
    if (!x) return true;
    // learned, and still in two steps in the solves after it: once more from the start
    return x.done && twoStepCases(rows.filter((r) => r.at > x.lastAt)).some((y) => y.kind === c.kind && y.name === c.name);
  });
  return next ? { kind: next.kind, name: next.name, again: !!known.get(lessonSkill(next))?.good.length, since: null } : null;
}

// ─── the exercise ───

/** Read so many times without a mistake before it is hidden. */
export const READ_FIRST = 3;
export interface LessonTry {
  wrong: boolean;
  /** Its turns were hidden to the end. */
  memory?: boolean;
}
/** Whether the turns are hidden in the next try. `tries`: of this block, oldest first. After a mistake they are shown once more. */
export function hiddenNext(learn: "new" | "again", tries: readonly LessonTry[]): boolean {
  if (tries.at(-1)?.wrong) return false;
  return learn === "again" || tries.filter((t) => !t.wrong).length >= READ_FIRST;
}
