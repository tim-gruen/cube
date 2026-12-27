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
import { pastOf } from "./kept";
import { isPassed } from "./progress";
import { slotNames } from "./rows";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import { LEVEL_PARTS, type Level } from "../insights/levels";
import { GAP_TARGETS } from "../insights/gapTargets";
import { type Gap, targetParts } from "./goal";
import { type CoachRow, type PairRow, PARTS, isSolves, type PartId, type SkillId, type StoredPlan } from "./types";

/** Solves needed on each side that say something about it: a case comes up in few of them. */
export const MIN_SIDE = 15;
/**
 * And before anything is compared: evenings with it, and solves since. One
 * evening is one mood; whoever reads "enough" after it believes neither that
 * nor the next number (docs/coach/14-critique-2.md, 4).
 */
export const COMPARE = { days: 3, solves: 60 };
/** Finding pairs without a clock is slow on purpose: a rise in its first days is the exercise, not a result. */
const NEW_DAYS = 7;
const SIDE = 100;
const DAY = 86_400_000;

/** The seconds of a solve a skill is about; null: this solve says nothing about it. */
export function measureOf(skill: SkillId, slotOf: (p: PairRow) => PairRow["slot"] = (p) => p.slot): (r: CoachRow) => number | null {
  if (skill === "cross") return (r) => r.parts.cross;
  if (skill === "first-pair") return (r) => (r.pairs[0]?.ok ? r.pairs[0].look : null);
  if (skill === "two-pairs") return (r) => (r.pairs[1]?.ok ? r.pairs[1].look : null);
  if (skill === "lookahead") return (r) => r.parts.f2l_wait;
  if (skill === "slots:all" || skill === "slots:moves" || skill === "f2l-cases") return (r) => r.parts.f2l_turn;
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
  "f2l-cases": "F2L cases",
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
  /** Epoch ms of the first block, and of the last one's start. */
  since: number;
  last: number;
  /**
   * Whether it holds without the drill: the solves from CHECK_DAYS after the
   * last block on. Better in practice is not yet learned; that shows days
   * later (docs/coach/13-session.md). Null: too early, or nothing had got better.
   */
  later: { n: number; ms: number | null; days: number; verdict: "held" | "slipped" | "open" } | null;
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
  /** While waiting for more: solves still to do, once there are evenings enough; "week": slower at first, as it has to be. */
  waits?: number | "week";
  /** How the rest of the solve changed meanwhile, ms. */
  restMs: number | null;
  /** Tried again some days after the last practice, with nothing before it that day (coach/kept). */
  test?: { done: number; passed: number; ok: boolean; days: number };
  /** Practised on STUCK.days with STUCK.solves since, and still no clear change for the better. */
  stuck?: boolean;
  /** The part got better, but over FLAT solves since the solve as a whole did not. */
  flat?: boolean;
}

/** Without the drill for this long before the solves are asked again. */
export const CHECK_DAYS = 3;

/** `before`, `during`, `later`: ms of the solves before it was practised, while it was, and from CHECK_DAYS after on. */
export function holds(before: readonly number[], during: readonly number[], later: readonly number[]): "held" | "slipped" | "open" {
  if (later.length < MIN_SIDE) return "open";
  const lost = change(during, later);
  const gain = mean(before) - mean(during);
  if (lost && lost.lo > 0 && lost.diff > gain / 2) return "slipped";
  const kept = change(before, later);
  return kept && kept.hi < 0 ? "held" : "open";
}

/** So many solves without a gain as a whole: the time is elsewhere (06-coaching-evidence, 11; the number is ours). */
const FLAT = 300;

/** From here on a change worth having would show: another exercise, not the same once more. Ours; see coach/plan. */
export const STUCK = { days: 4, solves: 60 };

/** What was practised, the newest first. `rows`: newest first. */
export function practised(plans: readonly StoredPlan[], rows: readonly CoachRow[], now = Date.now()): Practised[] {
  const slotOf = slotNames(rows).of;
  const by = new Map<SkillId, { since: number; last: number; days: Set<string>; passed: number; untimed: boolean }>();
  for (const p of plans)
    for (const b of p.blocks) {
      if (b.startedAt === null || b.done === 0 || b.test || isSolves(b.skill)) continue;
      const x = by.get(b.skill) ?? { since: b.startedAt, last: b.startedAt, days: new Set<string>(), passed: 0, untimed: false };
      x.since = Math.min(x.since, b.startedAt);
      x.last = Math.max(x.last, b.startedAt);
      x.days.add(p.day);
      if (b.passed >= b.need) x.passed++;
      // the newest block: the first two steps of the lookahead drill have no clock
      if (b.startedAt === x.last) x.untimed = b.spec.type === "lookahead" && !!b.spec.step && b.spec.step !== "beat";
      by.set(b.skill, x);
    }
  const past = pastOf(plans, "9");
  return [...by]
    .sort((a, b) => b[1].last - a[1].last)
    .map(([skill, x]): Practised => {
      const p = past.get(skill);
      const since = rows.filter((r) => r.at >= x.since);
      const whole = (rs: readonly CoachRow[]) => winsor(rs.slice(0, SIDE).map((r) => r.ms));
      const m = measureOf(skill, slotOf);
      const take = (rs: readonly CoachRow[]) => rs.flatMap((r) => (m(r) === null ? [] : [{ v: m(r)!, rest: r.ms - m(r)! }])).slice(0, SIDE);
      const after = take(rows.filter((r) => r.at >= x.since));
      const before = take(rows.filter((r) => r.at < x.since));
      const a = winsor(before.map((y) => y.v));
      const b = winsor(after.map((y) => y.v));
      const missing = Math.max(COMPARE.solves - since.length, MIN_SIDE - b.length, 0);
      const early = x.untimed && now - x.since < NEW_DAYS * DAY && a.length > 0 && b.length > 0 && mean(b) > mean(a);
      const enough = a.length >= MIN_SIDE && x.days.size >= COMPARE.days && !missing && !early;
      const c = enough ? change(a, b) : null;
      const from = x.last + CHECK_DAYS * DAY;
      const part = (rs: readonly CoachRow[]) => winsor(take(rs).map((y) => y.v));
      const during = part(rows.filter((r) => r.at >= x.since && r.at < from));
      const gained = enough && a.length >= MIN_SIDE && during.length >= MIN_SIDE && (change(a, during)?.hi ?? 0) < 0;
      const after3 = now >= from && gained ? part(rows.filter((r) => r.at >= from)) : null;
      return {
        skill,
        name: skillName(skill),
        since: x.since,
        last: x.last,
        later: after3 && { n: after3.length, ms: after3.length ? mean(after3) : null, days: Math.floor((now - x.last) / DAY), verdict: holds(a, during, after3) },
        days: x.days.size,
        passed: x.passed,
        before: a.length ? mean(a) : null,
        after: b.length ? mean(b) : null,
        nBefore: a.length,
        nAfter: b.length,
        change: c,
        ...(!enough && (early ? { waits: "week" as const } : missing && x.days.size >= COMPARE.days ? { waits: missing } : {})),
        verdict: !c ? "wait" : c.hi < 0 ? "faster" : c.lo > 0 ? "slower" : "noise",
        ...(p?.test && { test: { done: p.test.b.done, passed: p.test.b.passed, ok: isPassed(p.test.b), days: Math.round((Date.parse(p.test.day) - Date.parse(p.practice.day)) / DAY) } }),
        ...(c && c.hi < 0 && since.length >= FLAT && (change(whole(rows.filter((r) => r.at < x.since)), whole(since))?.hi ?? 0) >= 0 && { flat: true }),
        ...(c && c.hi >= 0 && x.days.size >= STUCK.days && b.length >= STUCK.solves && { stuck: true }),
        restMs: enough ? mean(winsor(after.map((y) => y.rest))) - mean(winsor(before.map((y) => y.rest))) : null,
      };
    });
}

/** For the plan: what did not move, what got better with practice and worse again without it, what got better without the solves following. */
export function lookBack(plans: readonly StoredPlan[], rows: readonly CoachRow[], now = Date.now()) {
  const past = practised(plans, rows, now);
  return { stuck: past.flatMap((p) => (p.stuck ? [p.skill] : [])), slipped: past.flatMap((p) => (p.later?.verdict === "slipped" ? [p.skill] : [])), flat: past.flatMap((p) => (p.flat ? [p.skill] : [])) };
}

/** What it was about, and what is timed, for the middle of a sentence. */
const ABOUT: Record<string, [topic: string, what: string]> = {
  cross: ["the cross", "it"],
  "first-pair": ["the first pair", "the wait"],
  "two-pairs": ["the second pair", "the wait"],
  lookahead: ["finding the next pair", "the waiting in F2L"],
  "slots:all": ["turning in F2L", "it"],
  "slots:moves": ["fewer turns in F2L", "the turning"],
  "recog:oll": ["seeing the OLL", "it"],
  "recog:pll": ["seeing the PLL", "it"],
  "ll-flow": ["seeing the OLL", "it"],
  "ll-flow:pll": ["seeing the PLL", "it"],
  clean: ["fewer mistakes", "what they cost you"],
  "last-turn": ["the last turn", "the wait"],
};
/** For the middle of a sentence: "the first pair". */
export const topicOf = (skill: SkillId): string => ABOUT[skill]?.[0] ?? inner(skillName(skill));
/** One wait, stored over the turn allowance: said as the gap between two turns, as everywhere. */
const asGap = (skill: SkillId, ms: number) => (["first-pair", "two-pairs", "recog:oll", "recog:pll", "ll-flow", "ll-flow:pll", "last-turn"].includes(skill) ? ms + TURN_ALLOWANCE_MS : ms);
const s1 = (ms: number) => (ms / 1000).toFixed(1);
/** Tenths, and hundredths where tenths would say the same twice. */
const pairOf = (a: number, b: number): [string, string] => (s1(a) === s1(b) ? [(a / 1000).toFixed(2), (b / 1000).toFixed(2)] : [s1(a), s1(b)]);
function spanWords(days: number): string {
  if (days <= 1) return "One day";
  if (days < 7) return `${days} days`;
  return days < 11 ? "One week" : `${["Two", "Three", "Four"][Math.round(days / 7) - 2] ?? Math.round(days / 7)} weeks`;
}
/** The test some days later, in words. */
const testText = (t: NonNullable<Practised["test"]>) => ` Tested after ${t.days} days without practice: ${t.passed} of ${t.done}. ${t.ok ? "You keep it." : "Not kept yet."}`;
/** "Two weeks on the first pair: the wait went from 0.9 to 0.6 s.", whether it held, and whether it is kept. */
export const weeksText = (p: Practised): string => weeks(p) + (p.test ? testText(p.test) : "");
function weeks(p: Practised): string {
  const [topic, what] = ABOUT[p.skill] ?? [inner(p.name), "it"];
  const head = `${spanWords(Math.max(1, Math.round((p.last - p.since) / DAY) + 1))} on ${topic}: `;
  if (p.verdict === "wait") {
    if (p.nBefore < MIN_SIDE) return `${head}there are not enough solves from before to compare with.`;
    const day = `Day ${p.days} on ${topic}. `;
    if (p.waits === "week") return `${day}It is slow at first, and meant to be. I compare after a week.`;
    if (p.waits) return `${day}I compare after ${p.waits} more timed ${p.waits === 1 ? "solve" : "solves"}.`;
    return `${day}I compare after three evenings.`;
  }
  const [a, b] = pairOf(asGap(p.skill, p.before!), asGap(p.skill, p.after!));
  const main = p.verdict === "noise" ? `${what} was ${a} s and is ${b} s. No clear change yet.` : `${what} went from ${a} to ${b} s.`;
  const l = p.later;
  if (!l) return head + main;
  if (l.verdict === "held") return `${head}${main} ${l.days} days after the last drill it still holds.`;
  if (l.verdict === "slipped") return `${head}${main} Without the drill it went back to ${s1(asGap(p.skill, l.ms!))} s.`;
  return l.n < MIN_SIDE ? `${head}${main} ${MIN_SIDE - l.n} more timed ${MIN_SIDE - l.n === 1 ? "solve" : "solves"} show whether it holds without the drill.` : head + main;
}
const inner = (s: string) => (/^[A-Z][a-z]/.test(s) ? `the ${s[0].toLowerCase()}${s.slice(1)}` : s);

/** What the goal has there, as `Practised.after` counts it; null: nothing to compare with. */
function goalOf(skill: SkillId, level: Level): number | null {
  if (skill === "first-pair") return GAP_TARGETS[level].first - TURN_ALLOWANCE_MS;
  if (skill === "two-pairs") return GAP_TARGETS[level].pair - TURN_ALLOWANCE_MS;
  const P = targetParts(LEVEL_PARTS[level]);
  const part = ({ cross: "cross", lookahead: "f2l_wait", "slots:all": "f2l_turn", "slots:moves": "f2l_turn", "recog:oll": "oll_recog", "recog:pll": "pll_recog", "ll-flow": "oll_recog", "ll-flow:pll": "pll_recog" } as Partial<Record<string, PartId>>)[skill];
  return part ? P[part] : null;
}
/** A success is told for this long after its last practice. */
const TOLD_DAYS = 21;
/** The largest change that practice was followed by and that is no luck; null: none (yet), or it is gone again. */
export const bestChange = (all: readonly Practised[], now = Date.now()): Practised | null =>
  all.filter((p) => p.verdict === "faster" && p.later?.verdict !== "slipped" && now - p.last <= TOLD_DAYS * DAY).sort((a, b) => a.change!.diff - b.change!.diff)[0] ?? null;
const STAGE: Partial<Record<string, string>> = { cross: "cross", "first-pair": "f2l", "two-pairs": "f2l", lookahead: "f2l", "slots:all": "f2l", "slots:moves": "f2l", "recog:oll": "oll", "recog:pll": "pll" };
/** "The wait before the first pair is down from 1.8 to 0.8 s. That is enough for sub-12." The second only where the chart above it says so too: its stage is not over the goal. */
export function changeText(p: Practised, level: Level, gap: Pick<Gap, "stages"> | null): string {
  const inGoal = (gap?.stages.find((s) => s.id === STAGE[p.skill])?.overMs ?? Infinity) < 50;
  const [a, b] = pairOf(asGap(p.skill, p.before!), asGap(p.skill, p.after!));
  const goal = goalOf(p.skill, level);
  return `${NUMBER[p.skill] ? cap(NUMBER[p.skill]!) : cap(inner(p.name))} is down from ${a} to ${b} s.${goal !== null && p.after! <= goal * 1.1 && inGoal ? ` That is enough for sub-${level}.` : ""}`;
}
/** What a skill is measured by in a solve, as the subject of a sentence. */
const NUMBER: Partial<Record<string, string>> = {
  cross: "your cross",
  "first-pair": "the wait before the first pair",
  "two-pairs": "the wait before the second pair",
  lookahead: "all the waiting in F2L",
  "recog:oll": "the time to see the OLL",
  "recog:pll": "the time to see the PLL",
  "ll-flow": "the time to see the OLL",
  "ll-flow:pll": "the time to see the PLL",
  "last-turn": "the wait before the last turn",
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** Today's solves next to the week before, as numbers only: a dozen solves prove nothing. "": too few, or nothing to measure. */
export function numbersText(skill: SkillId, today: readonly CoachRow[], before: readonly CoachRow[]): string {
  const m = measureOf(skill);
  const avg = (rs: readonly CoachRow[], least: number) => {
    const xs = rs.flatMap((r) => m(r) ?? []);
    return xs.length >= least ? s1(asGap(skill, mean(winsor(xs)))) : null;
  };
  const now = avg(today, 8);
  const was = avg(before, 20);
  if (!NUMBER[skill] || now === null) return "";
  return `In today's solves ${NUMBER[skill]} was ${now} s on average${was === null ? "" : `, in the week before ${was} s`}.`;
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
