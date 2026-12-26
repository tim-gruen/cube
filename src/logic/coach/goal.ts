/**
 * The goal, how far it is, whether the pace gets there, and where in the
 * solve the difference sits.
 *
 * Where you are is a cuber's average of the last CURRENT_WINDOW solves (the
 * fastest and slowest 5 % left out), and the parts are the means of exactly
 * the solves kept, so parts and average cannot disagree: Σ parts = average,
 * Σ (part − its target) = average − goal, to the millisecond. Medians would
 * be tidier per part and would not add up.
 *
 * The pace is a line through the practice days, not through the solves:
 * solves of one day share its form, so days are the independent samples. A
 * direction is only named when its 95 % interval leaves out zero, and no
 * date is ever given: nobody knows how long 15 to 12 takes, and the last
 * seconds come slower than the first.
 *
 * Pure.
 */

import { LEVELS, LEVEL_MOVES, LEVEL_PARTS, LEVEL_TARGETS, TOLERANCE, type Level, type LevelParts, autoLevel } from "../insights/levels";
import { mean, t975, trimmed } from "./stats";
import { type CoachRow, PARTS, type PartId, type PartTimes } from "./types";

/** Solves in "now". */
export const CURRENT_WINDOW = 50;
/** Fewer solves: no average is shown. */
export const MIN_AVERAGE = 12;
/** Fewer solves: no gap, no findings, no plan from the data. */
export const MIN_GAP = 25;
/** The pace needs this many solves on this many days over this long. */
export const PACE_SOLVES = 60;
export const PACE_DAYS = 6;
export const PACE_SPAN_DAYS = 14;
/** …and looks back this far. */
export const PACE_WINDOW_DAYS = 60;

const DAY = 86_400_000;
export type GoalChoice = Level | "auto";

/** The goal to work on: the chosen one; "auto": the level below the average. */
export const goalLevel = (choice: GoalChoice, averageMs: number | null): Level => (choice === "auto" ? autoLevel(averageMs) : choice);
/** The next goal once this one is reached (null: there is none). */
export const nextLevel = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) + 1] ?? null;

export const targetParts = (l: LevelParts): PartTimes => ({
  cross: l.cross,
  f2l_wait: l.f2lBetween + l.f2lInside,
  f2l_turn: l.f2lTurn,
  oll_recog: l.ollRecog,
  oll_exec: l.ollExec,
  pll_recog: l.pllRecog,
  pll_exec: l.pllExec,
  auf: l.auf,
  mistakes: l.mistakes,
  stop: 0,
});

export const meanParts = (rows: readonly CoachRow[]): PartTimes => Object.fromEntries(PARTS.map((p) => [p, mean(rows.map((r) => r.parts[p]))])) as PartTimes;

/** The solves "now" is made of: every current number on the page is a mean of exactly these. */
export const currentRows = (rows: readonly CoachRow[]): CoachRow[] => trimmed(rows.slice(0, CURRENT_WINDOW), (r) => r.ms).kept;

/** The mean wait before the first turn of the k-th pair, 0 to 3. */
export const waitBefore = (kept: readonly CoachRow[], k: number) => mean(kept.map((r) => r.pairs[k]?.look ?? 0));

/**
 * Rounded for showing, so that the rows of a list add up to its total as
 * shown: every value to `unit`, then the few units that are missing go to
 * the values rounded down the most.
 */
export function shown(values: readonly number[], unit: number): number[] {
  const total = Math.round(values.reduce((a, x) => a + x, 0) / unit);
  const out = values.map((x) => Math.floor(x / unit));
  const order = values.map((x, i) => ({ i, rest: x / unit - out[i] })).sort((a, b) => b.rest - a.rest);
  for (let k = 0, missing = total - out.reduce((a, x) => a + x, 0); k < missing; k++) out[order[k].i]++;
  return out.map((x) => x * unit);
}

/** The practice day of a moment: it ends at 4 in the morning. */
export function dayOf(ms: number): string {
  const d = new Date(ms - 4 * 3_600_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type Pace =
  /** Too few solves or days. */
  | { kind: "unknown"; solves: number; days: number }
  /** No direction the noise does not explain. */
  | { kind: "level"; perWeekMs: number; lo: number; hi: number }
  | { kind: "faster" | "slower"; perWeekMs: number; lo: number; hi: number };

/** `times`: every timed solve of the population (more than the rows reach back). */
export function paceOf(times: readonly { at: number; ms: number }[]): Pace {
  const newest = times.reduce((m, t) => Math.max(m, t.at), 0);
  const win = times.filter((t) => t.at > newest - PACE_WINDOW_DAYS * DAY);
  const byDay = new Map<string, { at: number; ms: number }[]>();
  for (const t of win) {
    const d = dayOf(t.at);
    byDay.set(d, [...(byDay.get(d) ?? []), t]);
  }
  const days = [...byDay.values()].map((xs) => ({ x: mean(xs.map((t) => t.at)) / (7 * DAY), y: trimmed(xs, (t) => t.ms).average, w: xs.length }));
  const span = days.length ? (Math.max(...days.map((d) => d.x)) - Math.min(...days.map((d) => d.x))) * 7 : 0;
  if (win.length < PACE_SOLVES || days.length < PACE_DAYS || span < PACE_SPAN_DAYS) return { kind: "unknown", solves: win.length, days: days.length };
  const W = days.reduce((a, d) => a + d.w, 0);
  const mx = days.reduce((a, d) => a + d.w * d.x, 0) / W;
  const my = days.reduce((a, d) => a + d.w * d.y, 0) / W;
  const sxx = days.reduce((a, d) => a + d.w * (d.x - mx) ** 2, 0);
  const slope = days.reduce((a, d) => a + d.w * (d.x - mx) * (d.y - my), 0) / sxx;
  const rss = days.reduce((a, d) => a + d.w * (d.y - my - slope * (d.x - mx)) ** 2, 0);
  const se = Math.sqrt(rss / (days.length - 2) / sxx);
  const h = t975(days.length - 2) * se;
  const lo = slope - h;
  const hi = slope + h;
  return { kind: hi < 0 ? "faster" : lo > 0 ? "slower" : "level", perWeekMs: slope, lo, hi };
}

export interface GapPart {
  id: PartId;
  nowMs: number;
  goalMs: number;
  /** now − goal; under zero: already better than the goal needs. */
  overMs: number;
  /** The same part in your own fastest quarter of these solves. */
  bestMs: number;
}
/** Where the F2L gap comes from. The three sum to the F2L's waiting and turning over goal. */
export interface F2lSplit {
  /** Fewer pauses. */
  pausesMs: number;
  /** Fewer moves (at the goal's time a move). */
  movesMs: number;
  /** Faster turning (at your moves). */
  speedMs: number;
  moves: number;
  goalMoves: number;
}
/** The stages as S1 counts them: with their share of mistakes and AUF waits. */
export interface StageGap {
  id: "cross" | "f2l" | "oll" | "pll";
  nowMs: number;
  goalMs: number;
  overMs: number;
  /** Within TOLERANCE of the goal. */
  near: boolean;
}
export interface Gap {
  level: Level;
  averageMs: number;
  overMs: number;
  /** In solve order. Their nowMs sum to averageMs, their overMs to overMs. */
  parts: GapPart[];
  /** The average of your fastest quarter (the bestMs sum to it). */
  bestQuarterMs: number;
  /** Solves it is made of (after leaving out the extremes). */
  n: number;
  stages: StageGap[];
  f2l: F2lSplit;
  /** The average solve, for drawing: the wait before each step, then the step (its own small pauses included). Sums to averageMs. */
  strip: { stage: "cross" | "f2l" | "oll" | "pll" | "auf"; pair?: number; waitMs: number; turnMs: number }[];
}

/** `rows`: newest first. Null: fewer than MIN_GAP. */
export function gapOf(rows: readonly CoachRow[], level: Level): Gap | null {
  const win = rows.slice(0, CURRENT_WINDOW);
  if (win.length < MIN_GAP) return null;
  const { kept, average } = trimmed(win, (r) => r.ms);
  const now = meanParts(kept);
  const goal = targetParts(LEVEL_PARTS[level]);
  const quick = [...kept].sort((a, b) => a.ms - b.ms).slice(0, Math.ceil(kept.length / 4));
  const best = meanParts(quick);
  const at = (p: PartId) => now[p];
  // a stage's own time, its mistakes, its AUF waits (all of them stand before or after the PLL, but for a few)
  const wrong = (k: keyof CoachRow["wrongIn"]) => mean(kept.map((r) => r.wrongIn[k]));
  const stageNow = {
    cross: at("cross") + wrong("cross"),
    f2l: at("f2l_wait") + at("f2l_turn") + wrong("f2l"),
    oll: at("oll_recog") + at("oll_exec") + wrong("oll") + at("auf") * 0.2,
    pll: at("pll_recog") + at("pll_exec") + wrong("pll") + at("auf") * 0.8 + at("stop"),
  };
  const stages = (["cross", "f2l", "oll", "pll"] as const).map((id): StageGap => {
    const goalMs = LEVEL_TARGETS[level][id];
    return { id, nowMs: stageNow[id], goalMs, overMs: stageNow[id] - goalMs, near: stageNow[id] <= goalMs * (1 + TOLERANCE) };
  });
  const moves = mean(kept.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0)));
  const goalMoves = LEVEL_MOVES[level].f2l;
  const goalPer = goal.f2l_turn / goalMoves;
  const movesMs = (moves - goalMoves) * goalPer;
  const f2l: F2lSplit = { pausesMs: now.f2l_wait - goal.f2l_wait, movesMs, speedMs: now.f2l_turn - goal.f2l_turn - movesMs, moves, goalMoves };
  const strip: Gap["strip"] = [{ stage: "cross", waitMs: 0, turnMs: stageNow.cross }];
  const pairs = Math.max(0, ...kept.map((r) => r.pairs.length));
  const pairOf = (k: number, v: (p: CoachRow["pairs"][number]) => number) => mean(kept.map((r) => (r.pairs[k] ? v(r.pairs[k]) : 0)));
  for (let k = 0; k < pairs; k++) strip.push({ stage: "f2l", pair: k + 1, waitMs: waitBefore(kept, k), turnMs: pairOf(k, (p) => p.pause + p.turn) + wrong("f2l") / pairs });
  strip.push({ stage: "oll", waitMs: at("oll_recog"), turnMs: at("oll_exec") + wrong("oll") });
  strip.push({ stage: "pll", waitMs: at("pll_recog"), turnMs: at("pll_exec") + wrong("pll") });
  strip.push({ stage: "auf", waitMs: at("auf") + at("stop"), turnMs: 0 });
  return {
    level,
    stages,
    f2l,
    strip,
    averageMs: average,
    overMs: average - level * 1000,
    parts: PARTS.map((id) => ({ id, nowMs: now[id], goalMs: goal[id], overMs: now[id] - goal[id], bestMs: best[id] })),
    bestQuarterMs: mean(quick.map((r) => r.ms)),
    n: kept.length,
  };
}

/** The best average of n in a row, and the newest one (WCA: best and worst left out; 50 and up: 5 % each side). Oldest first. */
export function rollingAverages(ms: readonly number[], n: number): (number | null)[] {
  const cut = n >= 50 ? Math.ceil(n * 0.05) : 1;
  return ms.map((_, i) => {
    if (i + 1 < n) return null;
    const s = ms.slice(i + 1 - n, i + 1).sort((a, b) => a - b);
    return mean(s.slice(cut, n - cut));
  });
}
export interface Averages {
  best: number | null;
  now: number | null;
}
export function averagesOf(ms: readonly number[], n: number): Averages {
  const all = rollingAverages(ms, n).filter((x): x is number => x !== null);
  return { best: all.length ? Math.min(...all) : null, now: all.at(-1) ?? null };
}

export interface Progress {
  /** Timed solves of this kind. */
  solves: number;
  averageMs: number | null;
  single: number | null;
  ao5: Averages;
  ao12: Averages;
  ao100: Averages;
  pace: Pace;
}
/** `times`: every timed solve of the population, oldest first. */
export function progressOf(times: readonly { at: number; ms: number }[]): Progress {
  const ms = times.map((t) => t.ms);
  const recent = ms.slice(-CURRENT_WINDOW);
  return {
    solves: ms.length,
    averageMs: recent.length >= MIN_AVERAGE ? trimmed(recent, (x) => x).average : null,
    single: ms.length ? Math.min(...ms) : null,
    ao5: averagesOf(ms, 5),
    ao12: averagesOf(ms, 12),
    ao100: averagesOf(ms, 100),
    pace: paceOf(times),
  };
}
