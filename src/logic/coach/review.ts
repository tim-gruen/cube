/**
 * Did it help? For what was practised: the timed solves before the first
 * block against those after it, on exactly the seconds the block was meant to
 * shorten. And once a week: which parts moved. What to do next is the plan's
 * to say, not said a second time here.
 *
 * A difference the noise explains is called that (95 % interval of Welch's
 * comparison around zero). It never says a block CAUSED a change: solves get
 * faster anyway, so the rest of the solve is named beside it.
 *
 * Pure.
 */

import { type Change, change, holm, mean, winsor } from "./stats";
import { slotNames } from "./rows";
import { type CoachRow, type PairRow, PARTS, isSolves, type PartId, type SkillId, type StoredPlan } from "./types";

/** Solves needed on each side. */
export const MIN_SIDE = 15;
const SIDE = 100;
const DAY = 86_400_000;

/** The seconds of a solve a skill is about; null: this solve says nothing about it. */
export function measureOf(skill: SkillId, slotOf: (p: PairRow) => PairRow["slot"] = (p) => p.slot): (r: CoachRow) => number | null {
  if (skill === "cross") return (r) => r.parts.cross;
  if (skill === "first-pair") return (r) => (r.pairs[0]?.ok ? r.pairs[0].look : null);
  if (skill === "two-pairs") return (r) => (r.pairs[1]?.ok ? r.pairs[1].look : null);
  if (skill === "lookahead") return (r) => r.parts.f2l_wait;
  if (skill === "slots:all" || skill === "slots:moves") return (r) => r.parts.f2l_turn;
  if (skill.startsWith("slots:")) {
    const slots = skill.slice(6).split("+");
    return (r) => {
      const ps = r.pairs.filter((p) => p.ok && slots.includes(slotOf(p) ?? ""));
      return ps.length === slots.length ? ps.reduce((a, p) => a + p.look + p.pause + p.turn, 0) : null;
    };
  }
  if (skill === "recog:oll") return (r) => (r.oll.ok ? r.oll.look : null);
  if (skill === "recog:pll" || skill === "ll-flow:pll") return (r) => (r.pll.ok ? r.pll.look : null);
  if (skill === "ll-flow") return (r) => (r.oll.ok ? r.oll.look : null);
  if (skill.startsWith("drill:") || skill.startsWith("learn:")) {
    const [, kind, ...rest] = skill.split(":");
    const name = rest.join(":");
    if (kind === "f2l") return (r) => r.pairs.filter((p) => p.ok && p.case === `f2l:${name}`).map((p) => p.look + p.pause + p.turn)[0] ?? null;
    const k = kind as "oll" | "pll";
    return (r) => (r[k].ok && r[k].case === name ? r[k].look + r[k].exec : null);
  }
  if (skill === "last-turn") return (r) => (r.pll.ok ? r.lastAuf : null);
  // where such turns are: the turning of the whole solve, no single part of it
  if (skill.startsWith("turns:")) return (r) => r.parts.f2l_turn + r.parts.oll_exec + r.parts.pll_exec;
  if (skill.startsWith("alike:")) {
    // what went wrong whenever one of them came up
    const [, k, ...rest] = skill.split(":") as [string, "oll" | "pll", ...string[]];
    const names = rest.join(":").split("+").filter(Boolean);
    return (r) => (r[k].case !== null && (!names.length || names.includes(r[k].case)) ? r.wrongIn[k] : null);
  }
  if (skill.startsWith("fix:")) {
    // what went wrong whenever the case came up
    const [, k, ...rest] = skill.split(":") as [string, "oll" | "pll" | "f2l", ...string[]];
    const name = rest.join(":");
    // (which F2L pair a mistake was in is not kept: what the case took, all in all)
    if (k === "f2l") return measureOf(`drill:f2l:${name}`);
    return (r) => (r[k]?.case === name ? r.wrongIn[k] : null);
  }
  if (skill === "clean") return (r) => r.parts.mistakes;
  return (r) => r.ms;
}

const SKILL_NAME: Record<string, string> = {
  cross: "Cross",
  "first-pair": "Wait before the first pair",
  "two-pairs": "Wait before the second pair",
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
  "ll-flow": "Seeing the OLL",
  "ll-flow:pll": "Seeing the PLL",
  clean: "Mistakes",
  "last-turn": "Wait before the last turn",
  solves: "Whole solve",
};
export function skillName(skill: SkillId): string {
  if (SKILL_NAME[skill]) return SKILL_NAME[skill];
  if (skill.startsWith("turns:")) return `Turning, after ${skill.slice(6)}`;
  const [, kind, ...rest] = skill.split(":");
  if (skill.startsWith("alike:")) return rest[0] ? `${rest.join(":").split("+").join(" or ")}${kind === "pll" ? " perm" : ""}` : `${kind.toUpperCase()}s that look alike`;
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
  const slotOf = slotNames(rows).of;
  const by = new Map<SkillId, { since: number; last: number; days: Set<string>; passed: number }>();
  for (const p of plans)
    for (const b of p.blocks) {
      if (b.startedAt === null || b.done === 0 || isSolves(b.skill)) continue;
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
      const m = measureOf(skill, slotOf);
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
}
const WEEK_SIDE = 20;

/** How far back the week is compared. */
export const REVIEW_DAYS = 35;
/**
 * `times`: every timed solve. The counts and the total come from them, not
 * from `rows`: reading a solve takes time, so of a long history the rows may
 * not reach back far enough (yet). The parts need the rows.
 */
export function weekOf(rows: readonly CoachRow[], plans: readonly StoredPlan[], now: number, times: readonly { at: number; ms: number }[] = rows): Week {
  const split = <T extends { at: number }>(xs: readonly T[]) => {
    const week = xs.filter((r) => r.at > now - 7 * DAY);
    const before = xs.filter((r) => r.at <= now - 7 * DAY && r.at > now - REVIEW_DAYS * DAY);
    return { week, before, enough: week.length >= WEEK_SIDE && before.length >= WEEK_SIDE };
  };
  const all = split(times);
  const read = split(rows);
  const cmp = <T>(x: { week: T[]; before: T[] }, v: (r: T) => number) => change(winsor(x.before.map(v)), winsor(x.week.map(v)));
  const parts = all.enough && read.enough ? PARTS.map((id) => ({ id, c: cmp(read, (r) => r.parts[id])! })) : [];
  const p = holm(parts.map((x) => x.c.p));
  const real = parts.filter((x, i) => p[i] < 0.05 && Math.abs(x.c.diff) >= 50).map((x) => ({ id: x.id, diffMs: x.c.diff }));
  return {
    solves: all.week.length,
    earlier: all.before.length,
    total: all.enough ? cmp(all, (r) => r.ms) : null,
    better: real.filter((x) => x.diffMs < 0).sort((a, b) => a.diffMs - b.diffMs),
    worse: real.filter((x) => x.diffMs > 0).sort((a, b) => b.diffMs - a.diffMs),
    days: plans.filter((q) => q.blocks.some((b) => b.startedAt !== null && b.startedAt > now - 7 * DAY)).length,
  };
}
