/**
 * Did it help? For what was practised: the timed solves before the first
 * block against those after it, on exactly the seconds the block was meant to
 * shorten. And once a week: which parts moved, which did not, and the one
 * thing for next week.
 *
 * A difference the noise explains is called that (95 % interval of Welch's
 * comparison around zero). It never says a block CAUSED a change: solves get
 * faster anyway, so the rest of the solve is named beside it.
 *
 * Pure.
 */

import { type Change, change, holm, mean, winsor } from "./stats";
import { type CoachRow, PARTS, type PartId, type SkillId, type StoredPlan } from "./types";
import type { Subject } from "./plan";

/** Solves needed on each side. */
export const MIN_SIDE = 15;
const SIDE = 100;
const DAY = 86_400_000;

/** The seconds of a solve a skill is about; null: this solve says nothing about it. */
export function measureOf(skill: SkillId): (r: CoachRow) => number | null {
  if (skill === "cross") return (r) => r.parts.cross;
  if (skill === "first-pair") return (r) => (r.pairs[0]?.ok ? r.pairs[0].look : null);
  if (skill === "lookahead") return (r) => r.parts.f2l_wait;
  if (skill === "slots:all" || skill === "slots:moves") return (r) => r.parts.f2l_turn;
  if (skill.startsWith("slots:")) {
    const slots = skill.slice(6).split("+");
    return (r) => {
      const ps = r.pairs.filter((p) => p.ok && p.slot && slots.includes(p.slot));
      return ps.length === slots.length ? ps.reduce((a, p) => a + p.look + p.pause + p.turn, 0) : null;
    };
  }
  if (skill === "recog:oll") return (r) => (r.oll.ok ? r.oll.look : null);
  if (skill === "recog:pll") return (r) => (r.pll.ok ? r.pll.look : null);
  if (skill.startsWith("drill:")) {
    const [, kind, ...rest] = skill.split(":");
    const name = rest.join(":");
    if (kind === "f2l") return (r) => r.pairs.filter((p) => p.ok && p.case === `f2l:${name}`).map((p) => p.look + p.pause + p.turn)[0] ?? null;
    const k = kind as "oll" | "pll";
    return (r) => (r[k].ok && r[k].case === name ? r[k].look + r[k].exec : null);
  }
  if (skill === "clean") return (r) => r.parts.mistakes;
  return (r) => r.ms;
}

const SKILL_NAME: Record<string, string> = {
  cross: "Cross",
  "first-pair": "Wait before the first pair",
  lookahead: "Waiting in F2L",
  "slots:all": "Turning in F2L",
  "slots:moves": "Turning in F2L",
  "slots:BR+BL": "Back slots",
  "slots:FR": "Front right slot",
  "slots:FL": "Front left slot",
  "slots:BR": "Back right slot",
  "slots:BL": "Back left slot",
  "recog:oll": "Seeing the OLL",
  "recog:pll": "Seeing the PLL",
  clean: "Mistakes",
  solves: "Whole solve",
};
export function skillName(skill: SkillId): string {
  if (SKILL_NAME[skill]) return SKILL_NAME[skill];
  const [, kind, ...rest] = skill.split(":");
  return kind === "pll" ? `${rest.join(":")} perm` : rest.join(":");
}

export interface Practised {
  skill: SkillId;
  name: string;
  /** Epoch ms of the first block. */
  since: number;
  /** Days with a block of it, blocks passed. */
  days: number;
  passed: number;
  /** ms before and after; null: not enough solves on a side. */
  before: number | null;
  after: number | null;
  nBefore: number;
  nAfter: number;
  change: Change | null;
  verdict: "faster" | "slower" | "noise" | "wait";
  /** How the rest of the solve changed meanwhile, ms. */
  restMs: number | null;
}

/** What was practised, the newest first. `rows`: newest first. */
export function practised(plans: readonly StoredPlan[], rows: readonly CoachRow[]): Practised[] {
  const by = new Map<SkillId, { since: number; last: number; days: Set<string>; passed: number }>();
  for (const p of plans)
    for (const b of p.blocks) {
      if (b.startedAt === null || b.done === 0 || b.skill === "solves") continue;
      const x = by.get(b.skill) ?? { since: b.startedAt, last: b.startedAt, days: new Set<string>(), passed: 0 };
      x.since = Math.min(x.since, b.startedAt);
      x.last = Math.max(x.last, b.startedAt);
      x.days.add(p.day);
      if (b.passed >= b.need) x.passed++;
      by.set(b.skill, x);
    }
  return [...by]
    .sort((a, b) => b[1].last - a[1].last)
    .map(([skill, x]): Practised => {
      const m = measureOf(skill);
      const take = (rs: readonly CoachRow[]) => rs.flatMap((r) => (m(r) === null ? [] : [{ v: m(r)!, rest: r.ms - m(r)! }])).slice(0, SIDE);
      const after = take(rows.filter((r) => r.at >= x.since));
      const before = take(rows.filter((r) => r.at < x.since));
      const a = winsor(before.map((y) => y.v));
      const b = winsor(after.map((y) => y.v));
      const enough = a.length >= MIN_SIDE && b.length >= MIN_SIDE;
      const c = enough ? change(a, b) : null;
      return {
        skill,
        name: skillName(skill),
        since: x.since,
        days: x.days.size,
        passed: x.passed,
        before: a.length ? mean(a) : null,
        after: b.length ? mean(b) : null,
        nBefore: a.length,
        nAfter: b.length,
        change: c,
        verdict: !c ? "wait" : c.hi < 0 ? "faster" : c.lo > 0 ? "slower" : "noise",
        restMs: enough ? mean(winsor(after.map((y) => y.rest))) - mean(winsor(before.map((y) => y.rest))) : null,
      };
    });
}

export interface WeekPart {
  id: PartId;
  diffMs: number;
}
export interface Week {
  /** Solves in the last seven days, and in the four weeks before them. */
  solves: number;
  earlier: number;
  /** ms, week against the weeks before; null: not enough solves on a side. */
  total: Change | null;
  /** Beyond the noise, after the correction for asking about every part. */
  better: WeekPart[];
  worse: WeekPart[];
  /** Days with a started block. */
  days: number;
  /** What the plan would work on next. */
  next: Subject | null;
}
const WEEK_SIDE = 20;

export function weekOf(rows: readonly CoachRow[], plans: readonly StoredPlan[], subjects: readonly Subject[], now: number): Week {
  const week = rows.filter((r) => r.at > now - 7 * DAY);
  const before = rows.filter((r) => r.at <= now - 7 * DAY && r.at > now - 35 * DAY);
  const enough = week.length >= WEEK_SIDE && before.length >= WEEK_SIDE;
  const cmp = (v: (r: CoachRow) => number) => change(winsor(before.map(v)), winsor(week.map(v)));
  const parts = enough ? PARTS.map((id) => ({ id, c: cmp((r) => r.parts[id])! })) : [];
  const p = holm(parts.map((x) => x.c.p));
  const real = parts.filter((x, i) => p[i] < 0.05 && Math.abs(x.c.diff) >= 50).map((x) => ({ id: x.id, diffMs: x.c.diff }));
  return {
    solves: week.length,
    earlier: before.length,
    total: enough ? cmp((r) => r.ms) : null,
    better: real.filter((x) => x.diffMs < 0).sort((a, b) => a.diffMs - b.diffMs),
    worse: real.filter((x) => x.diffMs > 0).sort((a, b) => b.diffMs - a.diffMs),
    days: plans.filter((q) => q.blocks.some((b) => b.startedAt !== null && b.startedAt > now - 7 * DAY)).length,
    next: subjects[0] ?? null,
  };
}
