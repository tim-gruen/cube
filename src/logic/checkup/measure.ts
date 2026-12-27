/**
 * From attempts and solves to seconds: how much of an average solve is
 * turning, and how much is seeing.
 *
 * Every number here is a sum of "per solve" parts (averaged over the solves)
 * and of the two tested ones: C, a cross planned in peace, and F, an F2L known
 * by heart.
 *
 * F has to be the same quantity as the F2L of a solve and of the goal:
 *   - The goal's F2L has 32 turns, the tested ones have good solutions of 28.
 *     So F is the time a turn takes, times the goal's turns. Turns more than
 *     that in solves are choosing, which is seeing. The same for C.
 *   - An attempt begins with its first turn; in a solve there is a gap before
 *     it, and up to TURN_ALLOWANCE_MS of a gap is turning. That start is the
 *     hands' (`start`), not finding pairs.
 *
 *   hands   C + start + F + turning the OLL and PLL
 *   plan    cross in solves, and the wait before the first pair, − C
 *   pairs   the rest of the F2L in solves − start − F
 *   last    seeing the OLL and PLL, and waits around the top turns
 *
 * Together they are the solve, but for mistakes in the last layer. So an
 * error in C or F moves hands one way and seeing the other; `gapSe` counts it
 * twice where two of them are compared.
 *
 * In solves OLL and PLL are already apart: one look, then turns known by
 * heart. Fifty solves say that better than eight cases could, so the test of
 * the last layer only tells WHY it is seen late.
 *
 * Pure.
 */

import { LEVEL_MOVES, LEVEL_PARTS, type Level } from "../insights/levels";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import { mean, sd, trimmed } from "../coach/stats";
import type { CoachRow } from "../coach/types";
import { CROSS_WARMUP } from "./tasks";
import type { Checkup, Estimate, Skill, Trial } from "./types";

/** Solves compared with, and the fewest that say something. */
export const SOLVES = 50;
export const MIN_SOLVES = 25;
/** A stop this long in a cross with closed eyes: the plan was lost. */
export const LOST_MS = 800;
/** Fewer clean crosses say nothing about the hands. */
const MIN_CLEAN = 3;
/** Of an F2L's times, the fastest so many count: what the hands can do. */
const FASTEST = 2;
/**
 * Spread not seen in so few attempts, as a share of the time. F2Ls of the same
 * length still differ, and a day has its form. Assumed, see 08-check-up.md.
 */
const F2L_SPREAD = 0.08;
const DAY_FORM = 0.02;
/** Of the cross time at a level, what the hands need; the rest is hesitating. A rule of thumb. */
const CROSS_TURNING = 0.9;

/** What the goal leaves for each. Sums to the goal but for the mistakes in the last layer. */
export function goalsFor(level: Level): Record<Skill, number> {
  const p = LEVEL_PARTS[level];
  const first = p.f2lBetween / 4;
  return {
    hands: p.cross * CROSS_TURNING + p.f2lTurn + p.ollExec + p.pllExec,
    plan: p.cross * (1 - CROSS_TURNING) + p.mistakes * 0.1 + first,
    pairs: p.f2lBetween - first + p.f2lInside + p.mistakes * 0.6,
    last: p.ollRecog + p.pllRecog + p.auf,
  };
}

/** Per solve, ms. */
const first = (r: CoachRow) => r.pairs[0]?.look ?? 0;
const cross = (r: CoachRow) => r.parts.cross + r.wrongIn.cross;
/** What of the gap before the first pair counts as turning: all the allowance where there was a wait; else somewhere in it. */
const start = (r: CoachRow) => (first(r) > 0 ? TURN_ALLOWANCE_MS : TURN_ALLOWANCE_MS / 2);
const f2l = (r: CoachRow) => r.parts.f2l_wait + r.parts.f2l_turn + r.wrongIn.f2l - first(r) - start(r);
const f2lMoves = (r: CoachRow) => r.pairs.reduce((a, p) => a + p.moves, 0);
const lastTurn = (r: CoachRow) => r.parts.oll_exec + r.parts.pll_exec;
const lastSee = (r: CoachRow) => r.parts.oll_recog + r.parts.pll_recog + r.parts.auf;
/** Each skill: its part of a solve, and how often C and F are in it. */
const FORM: Record<Skill, { row: (r: CoachRow) => number; c: number; f: number }> = {
  hands: { row: (r) => lastTurn(r) + start(r), c: 1, f: 1 },
  plan: { row: (r) => cross(r) + first(r), c: -1, f: 0 },
  pairs: { row: f2l, c: 0, f: -1 },
  last: { row: lastSee, c: 0, f: 0 },
};

interface Known {
  ms: number;
  se: number;
}
/** `ms`: for the goal's number of turns, as for the F2L. `raw`: as they were done. */
export function knownCross(trials: readonly Trial[], level: Level): { known: (Known & { raw: number }) | null; clean: number; of: number } {
  const all = trials.flatMap((t) => (t.task === "cross" ? [t] : [])).slice(CROSS_WARMUP);
  const good = all.filter((t) => t.stopMs <= LOST_MS);
  const clean = good.map((t) => (t.ms / Math.max(1, t.turns - 1)) * (LEVEL_MOVES[level].cross - 1));
  const ms = mean(clean);
  return { clean: clean.length, of: all.length, known: clean.length >= MIN_CLEAN ? { ms, se: Math.hypot(Math.max(sd(clean), ms * 0.15) / Math.sqrt(clean.length), ms * DAY_FORM), raw: mean(good.map((t) => t.ms)) } : null };
}
/** `ms`: for the goal's number of turns. `raw`, `turns`: as they were done. */
export function knownF2l(trials: readonly Trial[], level: Level): Known & { raw: number; turns: number; learningMs: number } {
  const sets = new Map<number, { ms: number; turns: number }[]>();
  for (const t of trials) if (t.task === "f2l") sets.set(t.set, [...(sets.get(t.set) ?? []), t]);
  const fastest = [...sets.values()].map((xs) => [...xs].sort((a, b) => a.ms - b.ms).slice(0, FASTEST));
  // from the first turn to the last there is one gap less than there are turns
  const gaps = LEVEL_MOVES[level].f2l - 1;
  const best = fastest.map((xs) => mean(xs.map((t) => (t.ms / Math.max(1, t.turns - 1)) * gaps)));
  const ms = mean(best);
  const all = fastest.flat();
  // the best of the last two against the best of the two before: one that went wrong is no sign of learning
  const falls = [...sets.values()].flatMap((xs) => (xs.length >= 4 ? [Math.min(...xs.slice(-4, -2).map((t) => t.ms)) - Math.min(...xs.slice(-2).map((t) => t.ms))] : []));
  return {
    ms,
    se: Math.hypot(Math.max(sd(best), ms * F2L_SPREAD) / Math.sqrt(Math.max(1, best.length)), ms * DAY_FORM),
    raw: mean(all.map((t) => t.ms)),
    turns: mean(all.map((t) => t.turns)),
    learningMs: Math.max(0, mean(falls)),
  };
}
/** How much longer a case takes to begin as a surprise than known: both begin when it comes up on the screen, so the time to react is in both. */
export function lookOf(trials: readonly Trial[]): number | null {
  const by = looks(trials);
  return by.length >= 4 ? mean(by) : null;
}
function looks(trials: readonly Trial[]): number[] {
  const ll = trials.flatMap((t) => (t.task === "ll" && t.ok ? [t] : []));
  return ll.filter((t) => !t.again).flatMap((t) => {
    const known = ll.find((x) => x.again && x.case === t.case);
    return known ? [t.lookMs - known.lookMs] : [];
  });
}
/** Seeing a case on the screen takes this much: it is not known by sight. A rule of thumb. */
export const SLOW_LOOK_MS = 700;
/** Why the last layer is seen late: "unknown", not known by sight; "late", known, so looked at too late in solves. Null: not sure enough, or not tested. */
export function lookSays(trials: readonly Trial[]): "unknown" | "late" | null {
  const by = looks(trials);
  if (by.length < 4) return null;
  const off = (mean(by) - SLOW_LOOK_MS) / Math.max(1, sd(by) / Math.sqrt(by.length));
  return off >= 1.64 ? "unknown" : off <= -1.64 ? "late" : null;
}

export interface Measured {
  skills: Record<Skill, Estimate>;
  facts: Checkup["facts"];
  solves: number;
  /** How far chance may have moved (a over its goal) − (b over its goal), where a and b are one skill or several. */
  gapSe: (a: readonly Skill[], b: readonly Skill[]) => number;
}

/** The solves to go by, newest first: those since `since` (the last check-up) if they are enough, so that two check-ups share none. */
export function solvesFor(rows: readonly CoachRow[], since: number | null): CoachRow[] {
  const fresh = since === null ? rows : rows.filter((r) => r.at > since);
  return (fresh.length >= MIN_SOLVES ? fresh : rows).slice(0, SOLVES);
}

/**
 * Whether the last layer may turn out as the limit: only then its cases are
 * asked. What it is over the goal, and what all four skills are over it
 * together, both come from the solves alone (the tested times only move
 * between the others). One that is under the average of the other three cannot
 * be the largest, not even by chance (95 %, one side).
 */
export function lastLayerMatters(rows: readonly CoachRow[], level: Level): boolean {
  const { kept } = trimmed(rows, (r) => r.ms);
  const goals = goalsFor(level);
  const others = (["hands", "plan", "pairs"] as const).map((s) => ({ row: FORM[s].row, goal: goals[s] }));
  const ahead = (r: CoachRow) => lastSee(r) - goals.last - others.reduce((a, o) => a + o.row(r) - o.goal, 0) / 3;
  const xs = kept.map(ahead);
  return mean(xs) + (1.64 * sd(xs)) / Math.sqrt(Math.max(1, xs.length)) > 0;
}

/** `rows`: solvesFor. */
export function measure(trials: readonly Trial[], rows: readonly CoachRow[], level: Level): Measured {
  const { kept } = trimmed(rows, (r) => r.ms);
  const tested = knownCross(trials, level);
  // too few clean ones: the cross of the solves without its stops, and less sure of it
  const c = tested.known ?? { ms: mean(kept.map((r) => cross(r) - r.wrongIn.cross - r.cross.pause)), se: 250 };
  const f = knownF2l(trials, level);
  const goals = goalsFor(level);
  const sum = (skills: readonly Skill[], sign = 1) => ({ row: (r: CoachRow) => sign * skills.reduce((a, s) => a + FORM[s].row(r), 0), c: sign * skills.reduce((a, s) => a + FORM[s].c, 0), f: sign * skills.reduce((a, s) => a + FORM[s].f, 0) });
  const se = (x: ReturnType<typeof sum>) => Math.hypot(sd(kept.map(x.row)) / Math.sqrt(kept.length), x.c * c.se, x.f * f.se);
  const estimate = (s: Skill): Estimate => {
    const x = sum([s]);
    return { ms: mean(kept.map(x.row)) + x.c * c.ms + x.f * f.ms, se: se(x), goalMs: goals[s] };
  };
  return {
    skills: { hands: estimate("hands"), plan: estimate("plan"), pairs: estimate("pairs"), last: estimate("last") },
    solves: rows.length,
    facts: {
      cross: { knownMs: tested.known?.raw ?? null, inSolvesMs: mean(kept.map((r) => cross(r) + first(r))), clean: tested.clean, of: tested.of },
      f2l: { knownMs: f.raw, inSolvesMs: mean(kept.map(f2l)), turns: f.turns, inSolvesTurns: mean(kept.map(f2lMoves)), handsMs: f.ms, learningMs: f.learningMs },
      last: { turnMs: mean(kept.map(lastTurn)), seeMs: mean(kept.map(lastSee)), lookMs: lookOf(trials) },
    },
    gapSe: (a, b) => {
      const [x, y] = [sum(a), sum(b, -1)];
      return se({ row: (r) => x.row(r) + y.row(r), c: x.c + y.c, f: x.f + y.f });
    },
  };
}
