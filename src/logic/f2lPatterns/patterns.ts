/**
 * What many F2Ls show that one cannot: which pairs are not found in time, when
 * looking ahead breaks down, which cases have no good solution yet, and how
 * many turns too many it all takes.
 *
 * "Broke" is one thing throughout: before or at this pair there was a stop, or
 * turns that achieved nothing (read.ts), or a pair the solver had shown and
 * then did not have (lookahead/shown): the strongest of the three, it was asked. It never says why: cubes show turns
 * and gaps.
 *
 * A statement is made only when all of these hold (as logic/coach/findings):
 *
 *   1. enough of its own (MIN_GROUP), and enough F2Ls at all (MIN_F2LS);
 *   2. after Holm's correction over every question of its family, less than
 *      ALPHA chance that any of them is luck;
 *   3. an amount that matters (MIN_MORE, MIN_EXCESS), not just "more than none";
 *   4. the newest F2Ls still show at least half of it.
 *
 * Each question about habits compares the solver's pairs with his other pairs
 * of the same kind of F2L and the same place in the order (Mantel–Haenszel), so
 * that a slot always taken last is not blamed for coming last. Of findings
 * that are the same pairs said twice (the back left slot, pieces at the back
 * left), only the one that explains more is kept: the others are asked again
 * among pairs alike in it.
 *
 * Cases ask about turns, which the beat does not change, so tries and solves
 * count together there; turns lost by getting lost are left out of them.
 *
 * `cost` is turns an F2L, a wait counted as the turns it had room for: so a
 * slot, a case and a beat rank against each other.
 *
 * Which pair was taken, of those that were open: example/choiceHabit.
 *
 * Too little for a statement is no reason for silence: `slots` are plain
 * counts, and `more` says how many tries are missing.
 *
 * Pure. Measured in patterns.test.ts.
 */

import { type Change, binomialTail, compare, holm, mean, tTail, winsor } from "../coach/stats";
import { type ChoiceHabit, choiceHabit } from "../example/choiceHabit";
import type { PairSlot } from "../lookahead/turns";
import { NORMAL_FILLER } from "../insights/normal";
import type { LostKind } from "./read";
import { type Halts, haltsOf } from "./halts";
import type { F2lRow, PairRow, Source } from "./rows";

/** The newest F2Ls looked at, of each source. Longer ago is another solver. */
export const WINDOW: Record<Source, number> = { drill: 120, solve: 250 };
/** From here on there is something to show: 40 pairs. */
export const MIN_F2LS = 10;
export const ALPHA = { habits: 0.03, cases: 0.02, waste: 0.01 };
/** Pairs of the kind asked about, and others to compare with. */
export const MIN_GROUP = 8;
const MIN_REST = 12;
/** It has to break this much more often. */
export const MIN_MORE = 0.12;
/** The beat: from one on, this much more often. */
const MIN_PACE_MORE = 0.2;
/** Turns over a good solution before a case is worth a word: an own way may be one longer. */
export const MIN_EXCESS = 2;
/** With a piece stuck the way out is improvised: more is allowed. */
const MIN_STUCK_EXCESS = 3;
/** Tries of one case. */
export const MIN_CASE = 4;
/** A case that broke this much more often than the others is lost, whatever its turns. */
const MIN_CASE_MORE = 0.25;
/** Turns taken back in this share of a case's tries belong to the way it is done; and so many of the others have to be good for the way to be a good one. */
const ALWAYS = 0.75;
/** A pair before it this long is a long one. */
export const LONG = 10;
/** Tries of the drill after which it is worth looking here again. */
export const SET = 10;
const ALL_SLOTS: readonly PairSlot[] = ["BL", "BR", "FL", "FR"];

export type HabitKind = "slot" | "back" | "hidden" | "stuck" | "order" | "long" | "after-back" | "turned";
export interface Habit {
  kind: HabitKind;
  /** As held (as at the start of an F2L where no gyroscope knew). */
  slot?: PairSlot;
  /** The slot is named as at the start of the F2L: nothing knew how the cube was held. */
  atStart?: true;
  /** 1 … 4. */
  order?: number;
  /** Pairs of the kind, and how many broke. */
  n: number;
  broke: number;
  /** The others. */
  restN: number;
  restBroke: number;
  /** Of its pairs, those shown before their turn, and how many of them were not had. */
  shown?: { n: number; missed: number };
  p: number;
  cost: number;
}
export interface PaceLimit {
  /** The fastest beat it held at, the slowest it broke at. */
  holds: number;
  breaks: number;
  below: { n: number; broke: number };
  above: { n: number; broke: number };
  p: number;
  cost: number;
}
export interface WeakCase {
  caseId: string;
  /** As held (see Habit): where most of the turns are lost. */
  slot: PairSlot;
  /** False: as at the start of the F2L, the grip is not known. */
  held: boolean;
  n: number;
  /** Turns the ways used take, those taken back left out, and those of the way recommended. */
  used: number;
  good: number;
  over: number;
  /** Stops before it, of the times it had to be looked for, and before the other cases. */
  late: { n: number; stops: number; restN: number; restStops: number };
  /** Tries with turns taken back, or the pair in wrong (`wrong`: more than half of them). */
  wasted: number;
  wrong: boolean;
  /** Different ways of solving it in that slot, by the tries without turns taken back. */
  ways: number;
  /**
   * What the turns show, and so what to practise. "long", "many": a good way
   * has to be learned. "wasted": the way is good, turns are taken back in it.
   * "late": the way is good, only the stop before it is long.
   */
  why: "long" | "many" | "wasted" | "late";
  /** Null: seen in every try, not tested ("many"). */
  p: number | null;
  cost: number;
  /** The example is how it is mostly done; false: one of several ways. */
  usual: boolean;
  /** … and nothing was taken back in it. */
  clean: boolean;
  /** A try of it that took too many turns: the F2L's id and the slot by its colours. */
  example: { id: string; src: Source; slot: PairSlot };
}
/** Pairs with a piece stuck in another slot, taken out the long way. */
export interface StuckCost {
  n: number;
  used: number;
  good: number;
  p: number;
  cost: number;
  example: { id: string; src: Source; slot: PairSlot };
}
/** How often an F2L had turns that achieved nothing, or a pair put in wrong. */
export interface Waste {
  key: "filler" | "wrong";
  /** F2Ls with it, of how many. */
  n: number;
  f2ls: number;
  /** Turns each time. */
  turns: number;
  /** Most of them when the pair was already under way. */
  inside: boolean;
  p: number;
  cost: number;
}
export interface SlotCount {
  slot: PairSlot;
  n: number;
  stops: number;
  lost: number;
  /** One or the other. */
  broke: number;
}
export interface Efficiency {
  f2ls: number;
  used: number;
  good: number;
  /** Turns over good solutions: the newer half against the older one; null: too few to say. */
  trend: Change | null;
}
export type Statement = { type: "habit"; habit: Habit } | { type: "pace"; pace: PaceLimit } | { type: "case"; weak: WeakCase } | { type: "stuck"; stuck: StuckCost } | { type: "waste"; waste: Waste } | { type: "choice"; choice: ChoiceHabit };

export interface Report {
  f2ls: Record<Source, number>;
  /** At least MIN_F2LS. */
  enough: boolean;
  /** F2Ls missing until then. */
  more: number;
  /** At most three, by cost. */
  statements: Statement[];
  /** Every weak case, by cost (at most eight). */
  weak: WeakCase[];
  slots: Record<Source, SlotCount[]>;
  /** Slots as held (gyroscope); false: as at the start of an F2L. */
  held: Record<Source, boolean>;
  /** How often each place in the order broke, by source. */
  order: Record<Source, { n: number; broke: number }[]>;
  efficiency: Record<Source, Efficiency | null>;
  /** Where the stops inside the pairs are (timed solves); null: too few pairs. */
  halts: Halts | null;
}

/** Turns an F2L. */
export const costOf = (s: Statement) => (s.type === "habit" ? s.habit.cost : s.type === "pace" ? s.pace.cost : s.type === "case" ? s.weak.cost : s.type === "stuck" ? s.stuck.cost : s.type === "choice" ? s.choice.cost : s.waste.cost);

/** A pair that could have been looked for, with what came before it. */
interface Asked {
  p: PairRow;
  row: F2lRow;
  prev: PairRow | null;
  /** As held where the source knows it, else the cross frame's; null: not known just here. */
  slot: PairSlot | null;
  broke: boolean;
  /** Of the newest third. */
  recent: boolean;
  stratum: string;
}

const brokeAt = (p: PairRow) => (p.had === undefined ? p.stop || p.lost > 0 : !p.had);
/** Turns the solver would have had for it; one very long stop is not ten. */
const lostTurns = (p: PairRow) => p.lost + (p.stop ? Math.min(12, p.wait ?? 0) : 0);

/** Upper tail of the normal distribution (many degrees of freedom of the t). */
const zTail = (z: number) => tTail(z, 1e4);

/** Does `is` break more often than the rest, in strata alike in everything else? One-sided, with the continuity correction. */
function moreOften(xs: readonly Asked[], is: (a: Asked) => boolean, stratum: (a: Asked) => string): { p: number; more: number } {
  const strata = new Map<string, { a: number; n1: number; b: number; n0: number }>();
  for (const x of xs) {
    const k = stratum(x);
    let s = strata.get(k);
    if (!s) strata.set(k, (s = { a: 0, n1: 0, b: 0, n0: 0 }));
    if (is(x)) {
      s.n1++;
      if (x.broke) s.a++;
    } else {
      s.n0++;
      if (x.broke) s.b++;
    }
  }
  let diff = 0;
  let variance = 0;
  let weight = 0;
  let more = 0;
  for (const { a, n1, b, n0 } of strata.values()) {
    const n = n1 + n0;
    if (!n1 || !n0) continue;
    const m = a + b;
    diff += a - (n1 * m) / n;
    variance += (n1 * n0 * m * (n - m)) / (n * n * (n - 1));
    const w = (n1 * n0) / n;
    weight += w;
    more += w * (a / n1 - b / n0);
  }
  if (!weight || variance <= 0) return { p: 1, more: 0 };
  return { p: zTail((diff - 0.5) / Math.sqrt(variance)), more: more / weight };
}

const count = (xs: readonly Asked[]) => ({ n: xs.length, broke: xs.filter((x) => x.broke).length });

interface Question {
  habit: Pick<Habit, "kind" | "slot" | "order">;
  is: (a: Asked) => boolean;
  /** Left out of the comparison: nothing is known of it. */
  known?: (a: Asked) => boolean;
  /** The order itself is asked about: not a stratum then. */
  order?: true;
}

const QUESTIONS: readonly Question[] = [
    ...ALL_SLOTS.map((slot): Question => ({ habit: { kind: "slot", slot }, is: (a) => a.slot === slot, known: (a) => a.slot !== null })),
    { habit: { kind: "back" }, is: (a) => a.p.held?.[0] === "B", known: (a) => a.p.held !== null },
    { habit: { kind: "hidden" }, is: (a) => a.p.hidden === true, known: (a) => a.p.hidden !== null },
    { habit: { kind: "after-back" }, is: (a) => a.prev?.into?.[0] === "B", known: (a) => a.prev !== null && a.prev.into !== null },
    { habit: { kind: "stuck" }, is: (a) => a.p.corner === "other" || a.p.edge === "other" },
    ...[1, 2, 3, 4].map((order): Question => ({ habit: { kind: "order", order }, is: (a) => a.p.n === order, order: true, known: (a) => order === 1 || a.p.n > 1 })),
    { habit: { kind: "long" }, is: (a) => a.prev !== null && a.prev.used >= LONG, known: (a) => a.prev !== null },
    { habit: { kind: "turned" }, is: (a) => a.p.turned, known: (a) => a.prev !== null },
];

function habits(xs: readonly Asked[], f2ls: number): Habit[] {
  const out: Habit[] = [];
  const chosen: Question[] = [];
  // the strongest first; then the others among pairs alike in it
  for (let round = 0; round < 3; round++) {
    const open = QUESTIONS.filter((q) => !chosen.includes(q)).flatMap((q) => {
      const pool = q.known ? xs.filter(q.known) : xs;
      const mine = pool.filter(q.is);
      const rest = pool.filter((a) => !q.is(a));
      if (mine.length < MIN_GROUP || rest.length < MIN_REST) return [];
      const stratum = (a: Asked) => `${a.row.src}${a.p.had === undefined ? "" : "shown"}${q.order ? "" : a.stratum}${chosen.map((c) => +c.is(a)).join("")}`;
      return [{ q, pool, mine, rest, stratum, ...moreOften(pool, q.is, stratum) }];
    });
    const ps = holm(open.map((o) => o.p));
    const found = open
      .map((o, i) => ({ ...o, p: ps[i] }))
      .filter((o) => {
        if (o.p >= ALPHA.habits || o.more < MIN_MORE) return false;
        const newest = o.pool.filter((a) => a.recent);
        return newest.filter(o.q.is).length < MIN_GROUP || moreOften(newest, o.q.is, o.stratum).more >= o.more / 2;
      })
      .map((o) => {
        const broken = o.mine.filter((a) => a.broke);
        return { ...o, cost: ((o.more * o.mine.length) / f2ls) * mean(broken.map((a) => lostTurns(a.p))) };
      })
      .sort((a, b) => a.p - b.p || b.cost - a.cost)[0];
    if (!found) break;
    chosen.push(found.q);
    const [m, r] = [count(found.mine), count(found.rest)];
    const shown = found.mine.filter((a) => a.p.had !== undefined);
    out.push({ ...found.q.habit, ...(shown.length ? { shown: { n: shown.length, missed: shown.filter((a) => a.broke).length } } : {}), n: m.n, broke: m.broke, restN: r.n, restBroke: r.broke, p: found.p, cost: found.cost });
  }
  return out;
}

/** Both back slots, one after the other: that is the back, said once. */
function bothAtBack(hs: readonly Habit[]): Habit[] {
  const two = hs.filter((h) => h.kind === "slot" && h.slot![0] === "B");
  if (two.length < 2) return [...hs];
  const [a, b] = two;
  const shown = { n: (a.shown?.n ?? 0) + (b.shown?.n ?? 0), missed: (a.shown?.missed ?? 0) + (b.shown?.missed ?? 0) };
  const back: Habit = { ...(shown.n ? { shown } : {}), kind: "back", n: a.n + b.n, broke: a.broke + b.broke, restN: a.restN - b.n, restBroke: a.restBroke - b.broke, p: Math.min(a.p, b.p), cost: a.cost + b.cost };
  return hs.flatMap((h) => (h === a ? [back] : h === b || h.kind === "back" ? [] : [h]));
}

/** The beat from which on it breaks down. The drill's own pairs only: a timed solve has no beat. */
function paceLimit(xs: readonly Asked[], f2ls: number): PaceLimit | null {
  const drill = xs.filter((a) => a.row.pace !== null);
  const paces = [...new Set(drill.map((a) => a.row.pace!))].sort((a, b) => a - b);
  const cuts = paces.slice(1).flatMap((breaks, i) => {
    const above = drill.filter((a) => a.row.pace! >= breaks);
    const below = drill.filter((a) => a.row.pace! < breaks);
    if (above.length < MIN_REST || below.length < MIN_REST) return [];
    return [{ holds: paces[i], breaks, above, below, ...moreOften(drill, (a) => a.row.pace! >= breaks, (a) => a.stratum) }];
  });
  const best = cuts.sort((a, b) => a.p - b.p)[0];
  if (!best) return null;
  const p = Math.min(1, best.p * cuts.length);
  if (p >= ALPHA.habits || best.more < MIN_PACE_MORE) return null;
  // got past it since: no limit any more
  const rate = (xs: readonly Asked[]) => xs.filter((a) => a.broke).length / xs.length;
  const now = best.above.filter((a) => a.recent);
  if (now.length >= MIN_GROUP && rate(now) - rate(best.below) < best.more / 2) return null;
  const broken = best.above.filter((a) => a.broke);
  return { holds: best.holds, breaks: best.breaks, below: count(best.below), above: count(best.above), p, cost: ((best.more * best.above.length) / f2ls) * mean(broken.map((a) => lostTurns(a.p))) };
}

/** Kinds of lost moments, and the share of F2Ls that may have one before it is a habit. */
const WASTE: Record<Waste["key"], { kinds: readonly LostKind[]; usual: number }> = {
  filler: { kinds: ["to-and-fro", "undone", "detour"], usual: NORMAL_FILLER },
  wrong: { kinds: ["wrong"], usual: 0.2 },
};
const wasted = (r: F2lRow, key: Waste["key"]) => r.pairs.filter((p) => p.kinds.some((k) => WASTE[key].kinds.includes(k)));
function wastes(rows: readonly F2lRow[]): Waste[] {
  const keys = Object.keys(WASTE) as Waste["key"][];
  const all = keys.map((key): Waste & { still: boolean } => {
    const has = rows.filter((r) => wasted(r, key).length > 0);
    const turns = has.reduce((a, r) => a + wasted(r, key).reduce((b, p) => b + p.lost, 0), 0);
    const lostInside = has.reduce((a, r) => a + wasted(r, key).reduce((b, p) => b + p.lostInside, 0), 0);
    const newest = rows.slice(0, Math.max(MIN_F2LS, Math.ceil(rows.length / 3)));
    const still = newest.filter((r) => wasted(r, key).length > 0).length / newest.length >= WASTE[key].usual;
    return { key, n: has.length, f2ls: rows.length, turns: turns / Math.max(1, has.length), inside: lostInside * 2 > turns, p: binomialTail(has.length, rows.length, WASTE[key].usual), cost: turns / rows.length, still };
  });
  const ps = holm(all.map((w) => w.p));
  return all.flatMap(({ still, ...w }, i) => (still && ps[i] < ALPHA.waste ? [{ ...w, p: ps[i] }] : []));
}

interface Try {
  p: PairRow;
  row: F2lRow;
  /** Turns over a good solution, those taken back left out. */
  over: number;
  slot: PairSlot;
  /** `slot` is as held; else as at the start of the F2L. */
  held: boolean;
}
/** "Front right" as held and as at the start of an F2L are two names: never one count. */
const bySlotName = (t: Try) => `${t.slot}${t.held ? "" : "?"}`;
const groupBy = <T>(xs: readonly T[], key: (x: T) => string) => {
  const out = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    const l = out.get(k);
    if (l) l.push(x);
    else out.set(k, [x]);
  }
  return out;
};
/** Turns taken back, or a pair in wrong: those are no way of solving it. A detour is, only a long one. */
const takenBack = (p: PairRow) => (p.kinds.every((k) => k === "detour") ? 0 : p.lost);
/** The way used most in a slot, by the tries without turns taken back. */
function waysOf(ts: readonly Try[]): { top: Try[]; usual: boolean; ways: number; several: boolean; clean: Try[] } {
  const clean = ts.filter((t) => takenBack(t.p) === 0);
  const ways = [...groupBy(clean, (t) => t.p.way).values()].sort((a, b) => b.length - a.length);
  const top = ways[0] ?? [];
  return { top, usual: top.length > 1 && top.length > (ways[1]?.length ?? 0), ways: ways.length, several: clean.length >= MIN_CASE && ways.length >= 3 && top.length * 2 <= clean.length, clean };
}
/** The try to show. `long`: one that took too many turns. */
function exampleTry(ts: readonly Try[], long: boolean): { t: Try; usual: boolean } {
  const { top, usual, clean } = waysOf(ts);
  if (usual && (!long || top[0].over > 0)) return { t: top[0], usual };
  // as long as they mostly are, not the longest
  const over = clean.filter((t) => t.over > 0);
  const typical = mean(over.map((t) => t.p.used));
  over.sort((a, b) => Math.abs(a.p.used - typical) - Math.abs(b.p.used - typical));
  return { t: (long ? over[0] : undefined) ?? clean[0] ?? ts[0], usual: false };
}

function turnsFindings(rows: readonly F2lRow[]): { weak: WeakCase[]; stuck: StuckCost | null } {
  const tries = rows.flatMap((row) => row.pairs.flatMap((p): Try[] => (p.good === null || !p.way ? [] : [{ p, row, over: p.used - (p.caseId === null ? p.lost : takenBack(p)) - p.good, slot: p.into ?? p.slot, held: p.into !== null }])));
  if (rows.length < MIN_F2LS) return { weak: [], stuck: null };
  const cases = tries.filter((t) => t.p.caseId !== null);
  const trapped = tries.filter((t) => t.p.caseId === null);
  // one spread for all cases: four tries of one cannot tell theirs
  const groups = [...groupBy(cases, (t) => t.p.caseId!)].filter(([, ts]) => ts.length >= MIN_CASE);
  const spread = (gs: readonly (readonly Try[])[]) => {
    let ss = 0;
    let df = 0;
    for (const ts of gs) {
      const xs = winsor(ts.map((t) => t.over));
      const m = mean(xs);
      ss += xs.reduce((a, x) => a + (x - m) ** 2, 0);
      df += xs.length - 1;
    }
    // never less than a turn: a history without any noise proves nothing either
    return { sd: Math.max(1, Math.sqrt(ss / Math.max(1, df))), df: Math.max(1, df) };
  };
  const s = spread(groups.map(([, ts]) => ts));
  const rate = (ts: readonly Try[]) => ts.filter((t) => brokeAt(t.p)).length / Math.max(1, ts.length);
  const asked = groups.flatMap(([caseId, ts]) => {
    const m = mean(winsor(ts.map((t) => t.over)));
    const newest = ts.slice(0, Math.max(3, Math.ceil(ts.length / 3)));
    const others = cases.filter((t) => t.p.caseId !== caseId);
    const base = Math.max(0.02, rate(others));
    const r = rate(ts);
    const se = Math.sqrt((base * (1 - base)) / ts.length);
    return [
      { caseId, ts, why: "long" as const, p: tTail((m - MIN_EXCESS) / (s.sd / Math.sqrt(ts.length)), s.df), ok: m > MIN_EXCESS && mean(newest.map((t) => t.over)) >= m / 2 },
      // the normal curve is no guide to a handful of tries
      ...(ts.length >= 6 && base < 0.75 ? [{ caseId, ts, why: "broke" as const, p: binomialTail(ts.filter((t) => brokeAt(t.p)).length, ts.length, base), ok: r - base >= Math.max(MIN_CASE_MORE, se) && rate(newest) >= r / 2 }] : []),
    ];
  });
  const stuckP = trapped.length >= MIN_REST ? tTail((mean(winsor(trapped.map((t) => t.over))) - MIN_STUCK_EXCESS) / (spread([trapped]).sd / Math.sqrt(trapped.length)), trapped.length - 1) : 1;
  const ps = holm([...asked.map((a) => a.p), stuckP]);

  const share = (ts: readonly Try[], is: (t: Try) => boolean) => ts.filter(is).length / Math.max(1, ts.length);
  const asked1 = (t: Try) => t.p.wait !== null;
  const isBack = (t: Try) => takenBack(t.p) > 0;
  const isLate = (t: Try) => t.p.stop;
  const describe = (caseId: string, ts: readonly Try[], found: "long" | "broke" | "many", p: number | null): WeakCase => {
    // tries whose slot is known as held name it, where there are enough of them
    const known = ts.filter((t) => t.held);
    const bySlot = [...groupBy(known.length >= MIN_CASE ? known : ts, bySlotName).values()].sort((a, b) => b.reduce((x, t) => x + t.over + lostTurns(t.p), 0) - a.reduce((x, t) => x + t.over + lostTurns(t.p), 0));
    // Taken back nearly every time, or no good way in the tries without it: that is how it is done, and it is too long.
    const clean = ts.filter((t) => !isBack(t));
    const always = share(ts, isBack) >= ALWAYS || (share(clean, (t) => t.over <= 0) < ALWAYS && mean(ts.map((t) => t.p.used - t.p.good!)) >= MIN_EXCESS);
    const over = mean(ts.map((t) => t.over + (always ? takenBack(t.p) : 0)));
    const others = cases.filter((t) => t.p.caseId !== caseId);
    const searched = ts.filter(asked1);
    // Only what the turns show: a way that is too long, or no way of one's own, is what to learn first, whatever
    // else goes on. A good way: then it is the turns taken back, or the stop before it, whichever stands out more.
    const backMore = share(ts, isBack) - share(others, isBack);
    const lateMore = share(searched, isLate) - share(others.filter(asked1), isLate);
    const why = found !== "broke" ? found : over >= MIN_EXCESS ? "long" : bySlot.some((b) => waysOf(b).several) ? "many" : backMore > lateMore ? "wasted" : "late";
    const own = why === "many" ? (bySlot.find((b) => waysOf(b).several) ?? bySlot[0]) : bySlot[0];
    const u = exampleTry(own, why === "long" || why === "many");
    const back = ts.filter(isBack);
    const rest = others.filter(asked1);
    return {
      caseId,
      slot: own[0].slot,
      held: own[0].held,
      n: ts.length,
      used: mean(ts.map((t) => t.p.used - (always ? 0 : takenBack(t.p)))),
      good: mean(ts.map((t) => t.p.ideal!)),
      late: { n: searched.length, stops: searched.filter(isLate).length, restN: rest.length, restStops: rest.filter(isLate).length },
      wasted: back.length,
      wrong: back.filter((t) => t.p.kinds.includes("wrong")).length * 2 > back.length,
      ways: waysOf(own).ways,
      usual: u.usual,
      clean: always || !isBack(u.t),
      over,
      why,
      p,
      cost: (Math.max(0, why === "wasted" || why === "late" ? mean(ts.map((t) => lostTurns(t.p))) : over) * ts.length) / rows.length,
      example: { id: u.t.row.id, src: u.t.row.src, slot: u.t.p.slot },
    };
  };
  const weak = new Map<string, WeakCase>();
  asked.forEach((a, i) => {
    if (ps[i] < ALPHA.cases && a.ok && !weak.has(a.caseId)) weak.set(a.caseId, describe(a.caseId, a.ts, a.why, ps[i]));
  });
  // many ways, none of them usual: seen, not inferred, so no test; listed only where they cost turns
  for (const [caseId, ts] of groups)
    if (!weak.has(caseId))
      for (const own of groupBy(ts, bySlotName).values()) {
        if (own.length >= MIN_CASE && waysOf(own).several && mean(own.map((t) => t.over)) >= MIN_EXCESS) {
          weak.set(caseId, describe(caseId, own, "many", null));
          break;
        }
      }
  const stuckOver = mean(trapped.map((t) => t.over));
  const typical = [...trapped].sort((a, b) => a.over - b.over)[Math.floor(trapped.length / 2)];
  return {
    weak: [...weak.values()].sort((a, b) => b.cost - a.cost).slice(0, 8),
    stuck:
      ps.at(-1)! < ALPHA.cases && stuckOver > MIN_STUCK_EXCESS
        ? { n: trapped.length, used: mean(trapped.map((t) => t.p.used - t.p.lost)), good: mean(trapped.map((t) => t.p.good!)), p: ps.at(-1)!, cost: (stuckOver * trapped.length) / rows.length, example: { id: typical.row.id, src: typical.row.src, slot: typical.p.slot } }
        : null,
  };
}
function efficiency(rows: readonly F2lRow[]): Efficiency | null {
  const known = rows.filter((r) => r.good !== null && r.pairs.length >= 3);
  if (!known.length) return null;
  const over = known.map((r) => r.used - r.good!);
  const half = Math.floor(known.length / 2);
  return { f2ls: known.length, used: mean(known.map((r) => r.used)), good: mean(known.map((r) => r.good!)), trend: half >= 8 ? compare(over.slice(half), over.slice(0, half)).change : null };
}

const knowsGrip = (rows: readonly F2lRow[]) => {
  const ps = rows.flatMap((r) => r.pairs);
  return ps.length > 0 && ps.filter((p) => p.held !== null).length >= ps.length * 0.6;
};
/** The pairs of one source, newest F2L first, that could have been looked for. */
const askedOf = (rows: readonly F2lRow[], held: boolean): Asked[] =>
  rows.flatMap((row, i) =>
    row.pairs.flatMap((p, k): Asked[] => (p.wait === null ? [] : [{ p, row, prev: k ? row.pairs[k - 1] : null, slot: held ? p.held : p.slot, broke: brokeAt(p), recent: i < Math.max(MIN_F2LS, rows.length / 3), stratum: String(p.n) }]))
  );

/** What a set of the drill is looked at for: the pattern it was started from. */
export type Goal = { habit: Pick<Habit, "kind" | "slot" | "order"> } | { waste: Waste["key"] } | { caseId: string } | { choice: true };
export interface SetResult {
  /** Pairs in question that came in time; waste: F2Ls without it. */
  good: number;
  n: number;
}
export function setResult(goal: Goal, rows: readonly F2lRow[]): SetResult {
  if ("habit" in goal) {
    const { kind, slot, order } = goal.habit;
    const q = QUESTIONS.find((x) => x.habit.kind === kind && x.habit.slot === slot && x.habit.order === order);
    const mine = q ? askedOf(rows, knowsGrip(rows)).filter((a) => (!q.known || q.known(a)) && q.is(a)) : [];
    return { good: mine.filter((a) => !a.broke).length, n: mine.length };
  }
  if ("caseId" in goal) {
    const mine = askedOf(rows, knowsGrip(rows)).filter((a) => a.p.caseId === goal.caseId);
    return { good: mine.filter((a) => !a.broke).length, n: mine.length };
  }
  if ("choice" in goal) {
    const there = rows.flatMap((r) => r.pairs.flatMap((p) => p.choice ?? []));
    return { good: there.filter((c) => !c.passed).length, n: there.length };
  }
  return { good: rows.filter((r) => !wasted(r, goal.waste).length).length, n: rows.length };
}

/** `rows` in any order. */
export function patterns(all: readonly F2lRow[]): Report {
  const newest = [...all].sort((a, b) => b.at - a.at);
  const of = (src: Source) => newest.filter((r) => r.src === src).slice(0, WINDOW[src]);
  const by: Record<Source, F2lRow[]> = { drill: of("drill"), solve: of("solve") };
  const rows = [...by.drill, ...by.solve].sort((a, b) => b.at - a.at);
  const f2ls = { drill: by.drill.length, solve: by.solve.length };
  const enough = rows.length >= MIN_F2LS;
  const held = { drill: knowsGrip(by.drill), solve: knowsGrip(by.solve) };

  const asked = [...askedOf(by.drill, held.drill), ...askedOf(by.solve, held.solve)];
  const slots = (src: Source): SlotCount[] =>
    ALL_SLOTS.map((slot) => {
      const mine = asked.filter((a) => a.row.src === src && a.slot === slot);
      return { slot, n: mine.length, stops: mine.filter((a) => a.p.stop).length, lost: mine.filter((a) => a.p.lost > 0).length, broke: count(mine).broke };
    });
  const order = (src: Source) => [1, 2, 3, 4].map((n) => count(asked.filter((a) => a.row.src === src && a.p.n === n)));

  const { weak, stuck } = turnsFindings(rows);
  // One source knows how the cube was held, the other does not (solves without a gyroscope): "back left" is two
  // different things there, so the other's slots are left out of the question. Its pairs count for all the rest.
  const grip = held.drill || held.solve;
  const named = grip ? asked.map((a) => (held[a.row.src] ? a : { ...a, slot: null })) : asked;
  const found = enough ? bothAtBack(habits(named, rows.length)).map((h): Habit => (h.slot && !grip ? { ...h, atStart: true } : h)) : [];
  const pace = enough ? paceLimit(asked, Math.max(1, f2ls.drill)) : null;
  const choice = enough ? choiceHabit(rows) : null;
  const statements: Statement[] = [
    ...found.map((habit): Statement => ({ type: "habit", habit })),
    ...(pace ? [{ type: "pace", pace } as const] : []),
    ...(enough ? wastes(rows) : []).map((waste): Statement => ({ type: "waste", waste })),
    ...(stuck ? [{ type: "stuck", stuck } as const] : []),
    ...(choice ? [{ type: "choice", choice } as const] : []),
    // one case may stand among the three; the list has the others
    ...weak.filter((w) => w.p !== null).slice(0, 1).map((w): Statement => ({ type: "case", weak: w })),
  ];
  statements.sort((a, b) => costOf(b) - costOf(a));
  // pairs with a stuck piece come late, and take too many turns: one weakness, said once, as what costs more
  const isStuck = (s: Statement) => s.type === "stuck" || (s.type === "habit" && s.habit.kind === "stuck");
  const once = statements.filter((s) => !isStuck(s) || s === statements.find(isStuck));
  return {
    f2ls,
    enough,
    more: Math.max(0, MIN_F2LS - rows.length),
    statements: once.slice(0, 3),
    weak,
    slots: { drill: slots("drill"), solve: slots("solve") },
    held,
    order: { drill: order("drill"), solve: order("solve") },
    efficiency: { drill: efficiency(by.drill), solve: efficiency(by.solve) },
    halts: haltsOf(by.solve),
  };
}
