/**
 * Did it help? For what was practised: the timed solves before the first
 * block against those after it, on exactly the seconds the block was meant to
 * shorten (coach/measure). And once a week: which parts moved. What to do next
 * is the plan's to say, not said a second time here.
 *
 * Three answers, not two: it changed; it did not, as far as a change worth
 * having goes; or it is too close to tell. Only the second is "no change". It
 * never says a block CAUSED a change: solves get faster anyway, so the rest of
 * the solve is named beside it.
 *
 * Pure.
 */

import { type Change, clearly, compare, holm, mean, winsor } from "./stats";
import { pastOf } from "./kept";
import { isPassed } from "./progress";
import { type Measure, type What, WORTH, WORTH_HAVING, isCase, measureOf } from "./measure";
import { type PracticeRef, howOf } from "../practice/howTo";
import { slotNames } from "./rows";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import { LEVEL_PARTS, type Level } from "../insights/levels";
import { GAP_TARGETS } from "../insights/gapTargets";
import { type Gap, targetParts } from "./goal";
import { type CoachRow, PARTS, type PairRow, isSolves, type PartId, type SkillId, type StoredBlock, type StoredPlan } from "./types";

/** Solves needed on each side that say something about it: a case comes up in few of them. */
export const MIN_SIDE = 15;
/** Of one case: fewer say as little, but there will not be more of them, and the interval knows how few they are. */
const MIN_CASE = 6;
const leastOf = (skill: SkillId) => (isCase(skill) ? MIN_CASE : MIN_SIDE);
/**
 * And before anything is compared: evenings with it. One evening is one mood.
 * MIN_SIDE solves on three evenings can already show a wait that fell by a
 * third; 60 would show it more often and take four times as long
 * (scripts/compare-noise.ts, docs/coach/13-session.md; both at 1 in 20, the
 * review asks for more, see stats clearly).
 */
export const COMPARE_DAYS = 3;
/** Finding pairs without a clock is slow on purpose: a rise in its first days is the exercise, not a result. */
const NEW_DAYS = 7;
const SIDE = 100;
const DAY = 86_400_000;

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
  /** Which of its weaknesses the blocks were for, most of them: that is what is measured. */
  how?: PracticeRef | null;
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
  /** Before and after, in the unit of its measure, mostly ms; null: not enough solves on a side. */
  before: number | null;
  after: number | null;
  nBefore: number;
  nAfter: number;
  change: Change | null;
  verdict: "faster" | "slower" | "noise" | "wait";
  /** Slower at first, as it has to be: compared after a week. */
  early?: boolean;
  /** While waiting, for a single case, once there are evenings enough: times it still has to come up. */
  comes?: number;
  /** What got shorter moved: the other half of the stops in F2L got longer meanwhile, ms before and after. Then nothing is won, and it is not told as a success. */
  moved?: { before: number; after: number };
  /** How the rest of the solve changed meanwhile. */
  rest: Change | null;
  /** Tried again some days after the last practice, with nothing before it that day (coach/kept). */
  test?: { done: number; passed: number; ok: boolean; days: number };
  /** Practised on STUCK.days with STUCK.solves since, and a change worth having would have shown by now. Not: we cannot tell. */
  stuck?: boolean;
  /** The part got better, but over FLAT solves since the solve as a whole did not. */
  flat?: boolean;
}

/** Without the drill for this long before the solves are asked again. */
export const CHECK_DAYS = 3;

/** `before`, `during`, `later`: ms of the solves before it was practised, while it was, and from CHECK_DAYS after on. */
export function holds(before: readonly number[], during: readonly number[], later: readonly number[], least = MIN_SIDE): "held" | "slipped" | "open" {
  if (later.length < least) return "open";
  const lost = compare(during, later).change;
  const gain = mean(before) - mean(during);
  if (lost && clearly(lost) === "worse" && lost.diff > gain / 2) return "slipped";
  const kept = compare(before, later).change;
  return kept && kept.hi < 0 ? "held" : "open";
}

/** So many solves without a gain as a whole: the time is elsewhere (06-coaching-evidence, 11; the number is ours). */
const FLAT = 300;

/** From here on a change worth having would show: another exercise, not the same once more. Ours; see coach/plan. */
export const STUCK = { days: 4, solves: 60 };

/** What most of these blocks were for, as far as it is measured apart, the newest of equals; the steps made smaller are for the same. */
function mostly(blocks: readonly StoredBlock[]): PracticeRef | null {
  const by = new Map<string, { how: PracticeRef; n: number }>();
  for (const b of [...blocks].sort((x, y) => y.startedAt! - x.startedAt!)) {
    const how = howOf(b);
    if (!how || how.easier) continue;
    const { what } = measureOf(b.skill, how);
    const key = what ? [what, how.slots, how.pair, how.sequence, how.turns].join("|") : "";
    by.set(key, { how, n: (by.get(key)?.n ?? 0) + 1 });
  }
  return [...by.values()].sort((a, b) => b.n - a.n)[0]?.how ?? null;
}

/** The two halves of the stops in F2L: practising against one lengthens the other at first. For the fair pairs of a solve, as four. */
const OTHER_HALF: Partial<Record<string, (p: PairRow) => number>> = { lookahead: (p) => p.pause, "slots:moves inside": (p) => p.look };
const fourOf = (f: (p: PairRow) => number) => (r: CoachRow) => {
  const ps = r.pairs.filter((p) => p.ok);
  return ps.length ? [(ps.reduce((a, p) => a + f(p), 0) / ps.length) * 4] : [];
};

/** What was practised, the newest first. `rows`: newest first. */
export function practised(plans: readonly StoredPlan[], rows: readonly CoachRow[], now = Date.now()): Practised[] {
  const slotOf = slotNames(rows).of;
  const by = new Map<SkillId, { since: number; last: number; days: Set<string>; passed: number; untimed: boolean; blocks: StoredBlock[] }>();
  for (const p of plans)
    for (const b of p.blocks) {
      if (b.startedAt === null || b.done === 0 || b.test || isSolves(b.skill)) continue;
      const x = by.get(b.skill) ?? { since: b.startedAt, last: b.startedAt, days: new Set<string>(), passed: 0, untimed: false, blocks: [] };
      x.blocks.push(b);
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
      const whole = (rs: readonly CoachRow[]) => rs.slice(0, SIDE).map((r) => r.ms);
      const how = mostly(x.blocks);
      const { of, unit, what } = measureOf(skill, how, slotOf);
      const inMs = unit === "ms" || unit === "gap";
      const least = leastOf(skill);
      const take = (rs: readonly CoachRow[]) => rs.flatMap((r) => { const v = of(r); return v === null ? [] : [{ v, rest: r.ms - v }]; }).slice(0, SIDE);
      const after = take(rows.filter((r) => r.at >= x.since));
      const before = take(rows.filter((r) => r.at < x.since));
      const a = before.map((y) => y.v);
      const b = after.map((y) => y.v);
      const both = compare(a, b);
      const comes = isCase(skill) && x.days.size >= COMPARE_DAYS ? least - b.length : 0;
      const early = x.untimed && now - x.since < NEW_DAYS * DAY && a.length > 0 && b.length > 0 && both.after > both.before;
      const enough = a.length >= least && x.days.size >= COMPARE_DAYS && b.length >= least && !early;
      const c = enough ? both.change : null;
      const way = clearly(c);
      const half = way === "better" ? OTHER_HALF[what ? `${skill} ${what}` : skill] : undefined;
      const other = half && compare(rows.filter((r) => r.at < x.since).flatMap(fourOf(half)).slice(0, SIDE), rows.filter((r) => r.at >= x.since).flatMap(fourOf(half)).slice(0, SIDE));
      const from = x.last + CHECK_DAYS * DAY;
      const part = (rs: readonly CoachRow[]) => take(rs).map((y) => y.v);
      const during = part(rows.filter((r) => r.at >= x.since && r.at < from));
      const gained = enough && during.length >= least && clearly(compare(a, during).change) === "better";
      const after3 = now >= from && gained ? part(rows.filter((r) => r.at >= from)) : null;
      return {
        skill,
        how,
        name: skillName(skill),
        since: x.since,
        last: x.last,
        later: after3 && { n: after3.length, ms: after3.length ? mean(winsor(after3)) : null, days: Math.floor((now - x.last) / DAY), verdict: holds(a, during, after3, least) },
        days: x.days.size,
        passed: x.passed,
        before: a.length ? both.before : null,
        after: b.length ? both.after : null,
        nBefore: a.length,
        nAfter: b.length,
        change: c,
        ...(early && { early }),
        ...(comes > 0 && { comes }),
        verdict: !c ? "wait" : way === "better" ? "faster" : way === "worse" ? "slower" : "noise",
        ...(other && clearly(other.change) === "worse" && { moved: { before: other.before, after: other.after } }),
        ...(p?.test && { test: { done: p.test.b.done, passed: p.test.b.passed, ok: isPassed(p.test.b), days: Math.round((Date.parse(p.test.day) - Date.parse(p.practice.day)) / DAY) } }),
        ...(way === "better" && since.length >= FLAT && (compare(whole(rows.filter((r) => r.at < x.since)), whole(since)).change?.hi ?? 0) >= 0 && { flat: true }),
        ...(c && c.hi >= 0 && c.lo > -WORTH_HAVING[unit] && x.days.size >= STUCK.days && since.length >= STUCK.solves && { stuck: true }),
        rest: enough && inMs ? compare(before.map((y) => y.rest), after.map((y) => y.rest)).change : null,
      };
    });
}

/** For the plan: what did not move, what got better with practice and worse again without it, what got better without the solves following. */
export function lookBack(plans: readonly StoredPlan[], rows: readonly CoachRow[], now = Date.now()) {
  const past = practised(plans, rows, now);
  return { stuck: past.flatMap((p) => (p.stuck ? [p.skill] : [])), slipped: past.flatMap((p) => (p.later?.verdict === "slipped" ? [p.skill] : [])), flat: past.flatMap((p) => (p.flat ? [p.skill] : [])), moved: past.some((p) => p.skill === "lookahead" && !!p.moved) };
}

/** What it was about, and what is timed, for the middle of a sentence. */
const ABOUT: Record<string, [topic: string, what: string]> = {
  cross: ["the cross", "it"],
  "first-pair": ["the first pair", "the wait"],
  "two-pairs": ["the second pair", "the wait"],
  lookahead: ["finding the next pair", "the waiting between pairs"],
  "slots:all": ["turning in F2L", "it"],
  "slots:moves": ["fewer turns in F2L", "the turning"],
  "recog:oll": ["seeing the OLL", "it"],
  "recog:pll": ["seeing the PLL", "it"],
  "ll-flow": ["seeing the OLL", "it"],
  "ll-flow:pll": ["seeing the PLL", "it"],
  clean: ["fewer mistakes", "what they cost you"],
  "last-turn": ["the last turn", "the wait"],
};
const pairsOf = (how?: PracticeRef | null) => `${(how?.slots ?? []).map((s) => skillName(`slots:${s}`).replace(/ slot$/, "").toLowerCase()).join(" and ")} pair`;
const NTH = ["", "first", "second", "third", "last"];
/** The same where one of its weaknesses is measured (coach/measure): topic, what in the sentence about the topic, and the whole of it standing alone. */
const NARROW: Record<What, (p: Pick<Practised, "how" | "name">) => [topic: string, what: string, alone: string]> = {
  "cross-turns": () => ["the cross", "it", "your cross"],
  "f2l-turns": () => ["fewer turns in F2L", "it", "your F2L"],
  "cross-mistakes": () => ["fewer mistakes in the cross", "what they cost you", "what mistakes in the cross cost you"],
  "f2l-mistakes": () => ["fewer mistakes in F2L", "what they cost you", "what mistakes in F2L cost you"],
  "top-mistakes": () => ["the top before OLL and PLL", "turning it back and forth", "turning the top back and forth"],
  "slot-wait": (p) => [`finding the ${pairsOf(p.how)}`, "the wait before it", `the wait before the ${pairsOf(p.how)}`],
  "pair-wait": (p) => [`the ${NTH[p.how?.pair ?? 0]} pair`, "the wait", `the wait before the ${NTH[p.how?.pair ?? 0]} pair`],
  inside: () => ["pairs without a stop", "the stopping inside them", "the stopping inside your pairs"],
  pace: (p) => [inner(p.name), "", ""],
};
type Said = Pick<Practised, "skill" | "how" | "name">;
const measured = (p: Said): Measure => measureOf(p.skill, p.how);
/** For the middle of a sentence: "the first pair". */
export const topicOf = (skill: SkillId): string => ABOUT[skill]?.[0] ?? inner(skillName(skill));
/** One wait, stored over the turn allowance: said as the gap between two turns, as everywhere. */
const asGap = (m: Measure, ms: number) => (m.unit === "gap" ? ms + TURN_ALLOWANCE_MS : ms);
const s1 = (ms: number) => (ms / 1000).toFixed(1);
/** Tenths, and hundredths where tenths would say the same twice. */
const pairOf = (a: number, b: number): [string, string] => (s1(a) === s1(b) ? [(a / 1000).toFixed(2), (b / 1000).toFixed(2)] : [s1(a), s1(b)]);
/** Two values of a measure, and what they are of. */
function valuesOf(p: Said, a: number, b: number): [string, string, unit: string] {
  const m = measured(p);
  if (m.unit === "turns") return [a.toFixed(1), b.toFixed(1), "turns"];
  return [...pairOf(asGap(m, a), asGap(m, b)), "s"];
}
const oneOf = (p: Said, x: number) => (measured(p).unit === "turns" ? `${x.toFixed(1)} turns` : `${s1(asGap(measured(p), x))} s`);
/** A slow sequence is measured against the turns around it. */
function paceWords(x: number): string {
  const pct = Math.round((x - 1) * 100);
  return pct >= 3 ? `${pct} % longer than your others` : pct <= -3 ? `${-pct} % less than your others` : "as long as your others";
}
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
  const m = measured(p);
  const least = leastOf(p.skill);
  const [topic, what] = m.what ? NARROW[m.what](p) : (ABOUT[p.skill] ?? [inner(p.name), "it"]);
  const head = `${spanWords(Math.max(1, Math.round((p.last - p.since) / DAY) + 1))} on ${topic}: `;
  if (p.verdict === "wait") {
    if (p.nBefore < least) return `${head}${isCase(p.skill) ? "it came up too rarely before to compare with" : "there are not enough solves from before to compare with"}.`;
    const day = `Day ${p.days} on ${topic}. `;
    if (p.early) return `${day}It is slow at first, and meant to be. I compare after a week.`;
    if (p.comes) return `${day}It has to come up ${timesWords(p.comes)} in your solves before I can compare.`;
    return p.days < COMPARE_DAYS ? `${day}I compare after three evenings.` : `${day}There are too few timed solves to compare yet.`;
  }
  const [a, b, unit] = valuesOf(p, p.before!, p.after!);
  const open = p.verdict !== "noise" ? "" : p.stuck ? " No clear change yet." : " That is too close to tell yet.";
  const main = m.unit === "pace" ? `its slow turns took ${paceWords(p.before!)}. Now they take ${paceWords(p.after!)}.${open}` : open ? `${what} was ${a} ${unit} and is ${b} ${unit}.${open}` : `${what} went from ${a} to ${b} ${unit}.`;
  if (p.moved) {
    const [x, y] = pairOf(p.moved.before, p.moved.after);
    return `${head}${main} But ${p.skill === "lookahead" ? "the stops inside your pairs" : "the waits before them"} went from ${x} to ${y} s.`;
  }
  const l = p.later;
  if (!l) return head + main;
  if (l.verdict === "held") return `${head}${main} ${l.days} days after the last drill it still holds.`;
  if (l.verdict === "slipped") return `${head}${main} Without the drill ${m.unit === "pace" ? `they take ${paceWords(l.ms!)} again` : `it went back to ${oneOf(p, l.ms!)}`}.`;
  if (l.n >= least) return head + main;
  return `${head}${main} ${isCase(p.skill) ? `It has to come up ${timesWords(least - l.n)}` : `${least - l.n} more timed ${least - l.n === 1 ? "solve" : "solves"}`} ${isCase(p.skill) ? "to show" : "show"} whether it holds without the drill.`;
}
const timesWords = (n: number) => (n === 1 ? "once more" : `${n} more times`);
const inner = (s: string) => (/^[A-Z][a-z]/.test(s) && !s.endsWith(" perm") ? `the ${s[0].toLowerCase()}${s.slice(1)}` : s);

/** What the goal has there, as `Practised.after` counts it; null: nothing to compare with. */
function goalOf(skill: SkillId, level: Level): number | null {
  if (skill === "first-pair") return GAP_TARGETS[level].first - TURN_ALLOWANCE_MS;
  if (skill === "two-pairs") return GAP_TARGETS[level].pair - TURN_ALLOWANCE_MS;
  const P = targetParts(LEVEL_PARTS[level]);
  const part = ({ cross: "cross", "slots:all": "f2l_turn", "slots:moves": "f2l_turn", "recog:oll": "oll_recog", "recog:pll": "pll_recog", "ll-flow": "oll_recog", "ll-flow:pll": "pll_recog" } as Partial<Record<string, PartId>>)[skill];
  return part ? P[part] : null;
}
/** A success is told for this long after its last practice. */
const TOLD_DAYS = 21;
/** The largest change that practice was followed by and that is no luck; null: none (yet), or it is gone again. */
export const bestChange = (all: readonly Practised[], now = Date.now()): Practised | null =>
  all.filter((p) => p.verdict === "faster" && !p.moved && p.later?.verdict !== "slipped" && now - p.last <= TOLD_DAYS * DAY).sort((a, b) => a.change!.diff * WORTH[measured(a).unit] - b.change!.diff * WORTH[measured(b).unit])[0] ?? null;
const STAGE: Partial<Record<string, string>> = { cross: "cross", "first-pair": "f2l", "two-pairs": "f2l", lookahead: "f2l", "slots:all": "f2l", "slots:moves": "f2l", "recog:oll": "oll", "recog:pll": "pll" };
/** "The wait before the first pair is down from 1.8 to 0.8 s. That is enough for sub-12." The second only where the chart above it says so too: its stage is not over the goal. */
export function changeText(p: Practised, level: Level, gap: Pick<Gap, "stages"> | null): string {
  const inGoal = (gap?.stages.find((s) => s.id === STAGE[p.skill])?.overMs ?? Infinity) < 50;
  const m = measured(p);
  if (m.unit === "pace") return `${p.name}: the slow turns took ${paceWords(p.before!)}. Now they take ${paceWords(p.after!)}.`;
  const [a, b, unit] = valuesOf(p, p.before!, p.after!);
  const goal = m.what ? null : goalOf(p.skill, level);
  const alone = m.what ? NARROW[m.what](p)[2] : (NUMBER[p.skill] ?? inner(p.name));
  return `${cap(alone)} is down from ${a} to ${b} ${unit}.${goal !== null && p.after! <= goal * 1.1 && inGoal ? ` That is enough for sub-${level}.` : ""}`;
}
/** What a skill is measured by in a solve, as the subject of a sentence. */
const NUMBER: Partial<Record<string, string>> = {
  cross: "your cross",
  "first-pair": "the wait before the first pair",
  "two-pairs": "the wait before the second pair",
  lookahead: "all the waiting between pairs",
  "recog:oll": "the time to see the OLL",
  "recog:pll": "the time to see the PLL",
  "ll-flow": "the time to see the OLL",
  "ll-flow:pll": "the time to see the PLL",
  "last-turn": "the wait before the last turn",
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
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
  /** What may be said of it. */
  way: "better" | "worse" | null;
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
  const cmp = <T>(x: { week: T[]; before: T[] }, v: (r: T) => number) => compare(x.before.map(v), x.week.map(v)).change;
  const parts = all.enough && read.enough ? PARTS.map((id) => ({ id, c: cmp(read, (r) => r.parts[id])! })) : [];
  const p = holm(parts.map((x) => x.c.p));
  const real = parts.filter((x, i) => p[i] < 0.05 && Math.abs(x.c.diff) >= 50).map((x) => ({ id: x.id, diffMs: x.c.diff }));
  const total = all.enough ? cmp(all, (r) => r.ms) : null;
  return {
    solves: all.week.length,
    earlier: all.before.length,
    total,
    way: clearly(total, "whole"),
    better: real.filter((x) => x.diffMs < 0).sort((a, b) => a.diffMs - b.diffMs),
    worse: real.filter((x) => x.diffMs > 0).sort((a, b) => b.diffMs - a.diffMs),
    days: plans.filter((q) => q.blocks.some((b) => b.startedAt !== null && b.startedAt > now - 7 * DAY)).length,
  };
}
