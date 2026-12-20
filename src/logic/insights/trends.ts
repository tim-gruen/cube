/**
 * Stage trends and the biggest lever — what to train next (premerge review
 * Part B item 2). One solve against a median is noisy; the last
 * TREND_WINDOW solves against the BASELINE_WINDOW before them show where the
 * time goes, and which part of the solve would give back the most.
 *
 * Per lever (a part of a CFOP solve — the cross, F2L split into the pauses
 * before pairs / inside pairs / turning, OLL and PLL recognition and
 * execution, the AUF waits, mistakes, and cube rotations when the gyroscope
 * recorded them) and per solve, one number of ms. A lever's window is the
 * newest TREND_WINDOW solves of the population; its baseline the
 * BASELINE_WINDOW solves before them. Its "lever": the ms per solve the
 * window would give back if no solve were slower than
 *   (a) your own best quarter (the 25th percentile of window + baseline), or
 *   (b) the sub-X target of levels.ts (the band under your usual: autoLevel)
 * — the mean, over the window's solves, of each one's excess (a sample
 * capped at the 90th percentile: one disaster is no lever). Ranked by (a)
 * (what you already do in your better solves), or by (b) on request.
 *
 * Samples are those baselines.ts takes: DNFs are left out; a stage that was
 * a skip, an xcross or broke is no sample for its levers (groupOf().ok,
 * idleSample); the AUF waits need both last-layer steps done. Mistakes are a
 * lever of their own, so the others leave the mistakes' time out. With
 * rotation data in most of the window ("gyro"), the F2L pauses come from the
 * solves with rotation data, regrips not counted (as the verdict compares
 * them), and the rotations are a lever; else the pauses count the regrips,
 * from every solve.
 *
 * The trend: the window's median (mistakes, rotations: mean — mostly 0)
 * against the baseline's; the sparkline: that rolling figure, one point per
 * solve, over the last TREND_SPARK solves.
 *
 * `pickFocus`: the Session focus card's topic — the #1 lever, kept while it
 * stays close to the top (no flip-flopping between two levers solve by solve).
 *
 * Pure.
 */

import { groupOf, idleSample, idleValue, median, stat } from "./baselines";
import { type Level, LEVEL_TARGETS, autoLevel } from "./levels";
import { BASELINE_WINDOW, type DrillTarget, MIN_SAMPLES, SITTING_GAP_MS, type SolveFacts, type Stat, TURN_ALLOWANCE_MS } from "./types";

/** Solves in the rolling window (an ao12, by stage). */
export const TREND_WINDOW = 12;
/** Rolling points in a sparkline (the newest is the window itself). */
export const TREND_SPARK = 24;
/** A lever's samples are capped at this quantile (of window + baseline) for its gain: one disaster is no lever. */
export const CAP_QUANTILE = 0.9;
/** A window needs this many samples of a lever to judge it. */
export const MIN_WINDOW_SAMPLES = 6;
/** A window's figure this far from the baseline's (and half its MAD) is a trend. */
export const TREND_FLOOR_MS = 100;
/** The Session focus card names a lever worth at least this per solve. */
export const FOCUS_MIN_MS = 300;
/** The card keeps its lever while it is worth this share of the top one. */
export const FOCUS_KEEP_SHARE = 0.75;

export type LeverId = "cross" | "f2l_between" | "f2l_inside" | "f2l_turn" | "oll_recog" | "oll_exec" | "pll_recog" | "pll_exec" | "auf" | "mistakes" | "rotation";
export type LeverGroup = "cross" | "f2l" | "oll" | "pll" | "solve";
export type RankBy = "own" | "target";

interface LeverDef {
  id: LeverId;
  group: LeverGroup;
  title: string;
  /** How to work on it, one line. */
  tip: string;
  /** "mean": mostly 0 (mistakes, rotations) — a median says nothing. */
  agg: "median" | "mean";
  /** The verdict items of the same topic, ids or id prefixes ("auf" → "auf:pll"…): leverOfVerdict. */
  verdictIds: string[];
  /** The solve's ms, null: no sample. `gyro`: rotation data in the window. */
  value: (f: SolveFacts, gyro: boolean) => number | null;
  /** The sub-X target (ms), null: none. */
  target: (l: Level) => number | null;
}

const look = (gap: number) => Math.max(0, gap - TURN_ALLOWANCE_MS);
const sum = (f: SolveFacts, group: string, pick: (u: SolveFacts["units"][number]) => number) => f.units.filter((u) => u.group === group).reduce((a, u) => a + pick(u), 0);
/** A pause category: from solves with rotation data, regrips not counted (gyro), else with them, from all. */
const pause = (c: "cross_pause" | "f2l_between" | "f2l_inside") => (f: SolveFacts, gyro: boolean) =>
  !idleSample(f, c) ? null : gyro ? (f.rotation ? idleValue(f, c) : null) : idleValue(f, c, true);
const ok = (f: SolveFacts, g: string) => groupOf(f, g).ok;

export const LEVERS: readonly LeverDef[] = [
  {
    id: "cross",
    group: "cross",
    title: "Cross",
    tip: "Plan the whole cross in inspection, then turn it without stopping.",
    agg: "median",
    verdictIds: ["stage:cross", "cross_pause", "turn:cross"],
    value: (f) => (ok(f, "cross") ? sum(f, "cross", (u) => u.totalMs - u.mistakeMs) : null),
    target: (l) => LEVEL_TARGETS[l].cross,
  },
  {
    id: "f2l_between",
    group: "f2l",
    title: "Pauses before F2L pairs",
    tip: "Look ahead: find the next pair while the last one goes in.",
    agg: "median",
    verdictIds: ["f2l_between"],
    value: pause("f2l_between"),
    target: (l) => look(LEVEL_TARGETS[l].pairGap) * 4,
  },
  {
    id: "f2l_inside",
    group: "f2l",
    title: "Pauses inside F2L pairs",
    tip: "Know each pair case's moves well enough to turn them in one go.",
    agg: "median",
    verdictIds: ["f2l_inside"],
    value: pause("f2l_inside"),
    target: () => 0,
  },
  {
    id: "f2l_turn",
    group: "f2l",
    title: "F2L turning",
    tip: "Fewer moves per pair and faster fingertricks: drill the pair cases.",
    agg: "median",
    verdictIds: ["stage:f2l", "turn:f2l"],
    value: (f) => (ok(f, "f2l") ? sum(f, "f2l", (u) => u.turnMs) : null),
    target: (l) => LEVEL_TARGETS[l].f2l - look(LEVEL_TARGETS[l].pairGap) * 4,
  },
  {
    id: "oll_recog",
    group: "oll",
    title: "OLL recognition",
    tip: "Recognise the case from the top and sides at a glance.",
    agg: "median",
    verdictIds: ["oll_recog"],
    value: (f) => (idleSample(f, "oll_recog") ? idleValue(f, "oll_recog") : null),
    target: (l) => look(LEVEL_TARGETS[l].ollGap),
  },
  {
    id: "oll_exec",
    group: "oll",
    title: "OLL execution",
    tip: "Drill your slowest OLL algorithms until they run without a stop.",
    agg: "median",
    verdictIds: ["stage:oll", "turn:oll"],
    value: (f) => (ok(f, "oll") ? sum(f, "oll", (u) => u.turnMs + u.pauseMs) : null),
    target: (l) => LEVEL_TARGETS[l].oll - look(LEVEL_TARGETS[l].ollGap),
  },
  {
    id: "pll_recog",
    group: "pll",
    title: "PLL recognition",
    tip: "Recognise PLLs from two sides (headlights, blocks).",
    agg: "median",
    verdictIds: ["pll_recog"],
    value: (f) => (idleSample(f, "pll_recog") ? idleValue(f, "pll_recog") : null),
    target: (l) => look(LEVEL_TARGETS[l].pllGap),
  },
  {
    id: "pll_exec",
    group: "pll",
    title: "PLL execution",
    tip: "Drill your slowest PLL algorithms until they run without a stop.",
    agg: "median",
    verdictIds: ["stage:pll", "turn:pll"],
    value: (f) => (ok(f, "pll") ? sum(f, "pll", (u) => u.turnMs + u.pauseMs) : null),
    target: (l) => LEVEL_TARGETS[l].pll - look(LEVEL_TARGETS[l].pllGap),
  },
  {
    id: "auf",
    group: "solve",
    title: "AUF waits",
    tip: "Predict the AUF during the algorithm before it; recognise from any angle.",
    agg: "median",
    verdictIds: ["auf", "mistake:auf"],
    value: (f) => (idleSample(f, "auf") ? idleValue(f, "auf") : null),
    target: () => 0,
  },
  {
    id: "mistakes",
    group: "solve",
    title: "Mistakes",
    tip: "Slow down where they happen: undone moves, wrong slots, broken algorithms.",
    agg: "mean",
    verdictIds: ["mistake:undo", "mistake:pair", "mistake:alg", "mistake:broken"],
    value: (f) => f.budget.mistakesMs,
    target: () => 0,
  },
  {
    id: "rotation",
    group: "f2l",
    title: "Cube rotations",
    tip: "Solve back pairs from where they are: d / U moves instead of a y.",
    agg: "mean",
    verdictIds: ["rotation"],
    value: (f, gyro) => (gyro && idleSample(f, "rotation") ? idleValue(f, "rotation") : null),
    target: () => null,
  },
];

export interface LeverPoint {
  id: string;
  ms: number;
}

export interface Lever {
  id: LeverId;
  group: LeverGroup;
  title: string;
  tip: string;
  verdictIds: string[];
  /** The window's figure (median, or mean for mistakes / rotations) and samples. */
  recentMs: number;
  recent: Stat;
  /** The baseline's figure; null: too few samples. */
  baseMs: number | null;
  base: Stat;
  /** recentMs − baseMs. */
  deltaMs: number | null;
  /** "better": lower than the baseline beyond noise. null: no baseline. */
  trend: "better" | "worse" | "steady" | null;
  /** Your best quarter: the 25th percentile of window + baseline. */
  bestQuarterMs: number;
  /** ms per solve back if no window solve were slower than your best quarter. */
  gainOwnMs: number;
  targetMs: number | null;
  /** ms per solve back at the sub-X target; null: no target. */
  gainTargetMs: number | null;
  /** The rolling figure, oldest first (the last is recentMs). */
  spark: number[];
  /** The window's samples, oldest first. */
  points: LeverPoint[];
  /** What the Train link trains, on which solve of the window (null: none). */
  drill: { solveId: string; target: DrillTarget } | null;
}

export interface StageTrend {
  group: "cross" | "f2l" | "oll" | "pll" | "solve";
  recentMs: number;
  baseMs: number | null;
  deltaMs: number | null;
}

export interface Trends {
  population: string;
  /** The sub-X band the targets are for. */
  level: Level;
  /** Rotation data in most of the window. */
  gyro: boolean;
  /** Solves in the window / the baseline. */
  windowN: number;
  /** The newest solves of the population in one sitting (no gap over SITTING_GAP_MS). */
  sittingN: number;
  baseN: number;
  /** Ranked (rankBy). */
  levers: Lever[];
  stages: StageTrend[];
}

/** The p-quantile (0…1), linear between neighbours, rounded. 0 for none. */
export function quantile(xs: readonly number[], p: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  return Math.round(s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo));
}

const mean = (xs: readonly number[]) => (xs.length ? Math.round(xs.reduce((a, x) => a + x, 0) / xs.length) : 0);
/** Mean excess over a level, per solve, each sample capped at `cap` (one disaster is no lever). */
const excess = (xs: readonly number[], level: number, cap: number) => mean(xs.map((x) => Math.max(0, Math.min(x, cap) - level)));

/** The population to show: the newest CFOP solve's (null: no CFOP solve). */
export function trendPopulation(facts: readonly SolveFacts[]): string | null {
  let best: SolveFacts | null = null;
  for (const f of facts) if (f.population.startsWith("CFOP|") && !f.isDNF && (!best || f.endedAt > best.endedAt)) best = f;
  return best?.population ?? null;
}

/** What the Train link of a lever trains, on which window solve (the one that lost the most, a case: the one that cost the most in all). */
function drillOf(def: LeverDef, win: readonly SolveFacts[], points: readonly LeverPoint[], q25: number): Lever["drill"] {
  if (!points.length) return null;
  const worst = points.reduce((a, p) => (p.ms > a.ms ? p : a), points[0]);
  switch (def.id) {
    case "cross":
      return { solveId: worst.id, target: { type: "trainer", trainer: "cross", stage: "cross" } };
    case "f2l_between":
    case "f2l_inside":
    case "f2l_turn":
    case "rotation":
      return { solveId: worst.id, target: { type: "trainer", trainer: "f2l", stage: "f2l-1" } };
    case "oll_recog":
    case "oll_exec":
    case "pll_recog":
    case "pll_exec": {
      const unitId = def.group as "oll" | "pll";
      const byCase = new Map<string, { lost: number; solveId: string; newest: number; kind: string }>();
      for (const p of points) {
        const f = win.find((x) => x.id === p.id);
        const c = f?.units.find((u) => u.id === unitId)?.case;
        if (!f || !c || c.name === "skip" || c.name === "other") continue;
        const e = byCase.get(c.name) ?? { lost: 0, solveId: f.id, newest: 0, kind: c.kind };
        e.lost += Math.max(0, p.ms - q25);
        if (f.endedAt > e.newest) Object.assign(e, { newest: f.endedAt, solveId: f.id });
        byCase.set(c.name, e);
      }
      const top = [...byCase].sort((a, b) => b[1].lost - a[1].lost || b[1].newest - a[1].newest)[0];
      if (!top || top[1].lost <= 0) return null;
      const [name, e] = top;
      return def.id.endsWith("recog")
        ? { solveId: e.solveId, target: { type: "trainer", trainer: unitId, stage: unitId, caseName: name } }
        : { solveId: e.solveId, target: { type: "drill", kind: e.kind, name } };
    }
    default:
      return null;
  }
}

/** Levers ranked: by the gain to your best quarter (then to the target), or the other way round. */
export function rankLevers(levers: readonly Lever[], by: RankBy = "own"): Lever[] {
  const t = (l: Lever) => l.gainTargetMs ?? -1;
  return [...levers].sort((a, b) => (by === "own" ? b.gainOwnMs - a.gainOwnMs || t(b) - t(a) : t(b) - t(a) || b.gainOwnMs - a.gainOwnMs) || a.id.localeCompare(b.id));
}

/**
 * The trends of a population (default: the newest CFOP solve's) from the
 * facts of the solves that count for baselines (any order, any population).
 * Null: no such population, or fewer than MIN_WINDOW_SAMPLES solves.
 */
export function buildTrends(facts: readonly SolveFacts[], options: { population?: string; level?: Level; rankBy?: RankBy; window?: number } = {}): Trends | null {
  const population = options.population ?? trendPopulation(facts);
  if (!population) return null;
  const W = options.window ?? TREND_WINDOW;
  const chain = facts.filter((f) => f.population === population && !f.isDNF).sort((a, b) => b.endedAt - a.endedAt); // newest first
  if (chain.length < MIN_WINDOW_SAMPLES) return null;
  const win = chain.slice(0, W);
  const baseSolves = chain.slice(W, W + BASELINE_WINDOW);
  const gyro = win.filter((f) => f.rotation).length * 2 >= win.length;
  const level = options.level ?? autoLevel(median(win.map((f) => f.timeMs)));

  const levers: Lever[] = [];
  for (const def of LEVERS) {
    const val = (f: SolveFacts) => def.value(f, gyro);
    const pointsOf = (fs: readonly SolveFacts[]) =>
      fs.flatMap((f) => {
        const v = val(f);
        return v === null ? [] : [{ id: f.id, ms: v }];
      });
    const points = pointsOf(win).reverse(); // oldest first
    if (points.length < MIN_WINDOW_SAMPLES) continue;
    const baseVals = pointsOf(baseSolves).map((p) => p.ms);
    const xs = points.map((p) => p.ms);
    const fig = (vs: readonly number[]) => (def.agg === "mean" ? mean(vs) : median(vs));
    const recent = stat(xs);
    const base = stat(baseVals);
    const recentMs = fig(xs);
    const baseMs = baseVals.length >= MIN_SAMPLES ? fig(baseVals) : null;
    const deltaMs = baseMs === null ? null : recentMs - baseMs;
    const noise = Math.max(TREND_FLOOR_MS, base.mad / 2);
    const trend = deltaMs === null ? null : deltaMs >= noise ? "worse" : -deltaMs >= noise ? "better" : "steady";
    const bestQuarterMs = quantile([...xs, ...baseVals], 0.25);
    const cap = quantile([...xs, ...baseVals], CAP_QUANTILE);
    const targetMs = def.target(level);
    // the rolling figure: one point per solve, each over the TREND_WINDOW solves up to it
    const spark: number[] = [];
    for (let k = Math.min(TREND_SPARK - 1, chain.length - W); k >= 0; k--) {
      const vs = pointsOf(chain.slice(k, k + W)).map((p) => p.ms);
      if (vs.length >= MIN_WINDOW_SAMPLES) spark.push(fig(vs));
    }
    levers.push({
      id: def.id,
      group: def.group,
      title: def.title,
      tip: def.tip,
      verdictIds: def.verdictIds,
      recentMs,
      recent,
      baseMs,
      base,
      deltaMs,
      trend,
      bestQuarterMs,
      gainOwnMs: excess(xs, bestQuarterMs, cap),
      targetMs,
      gainTargetMs: targetMs === null ? null : excess(xs, targetMs, cap),
      spark,
      points,
      drill: drillOf(def, win, points, bestQuarterMs),
    });
  }

  const stages: StageTrend[] = (["cross", "f2l", "oll", "pll", "solve"] as const).map((g) => {
    const of = (fs: readonly SolveFacts[]) => (g === "solve" ? fs.map((f) => f.timeMs) : fs.filter((f) => ok(f, g)).map((f) => groupOf(f, g).totalMs));
    const r = of(win);
    const b = of(baseSolves);
    const recentMs = median(r);
    const baseMs = b.length >= MIN_SAMPLES ? median(b) : null;
    return { group: g, recentMs, baseMs, deltaMs: baseMs === null || !r.length ? null : recentMs - baseMs };
  });

  let sittingN = 1;
  while (sittingN < chain.length && chain[sittingN - 1].endedAt - chain[sittingN].endedAt <= SITTING_GAP_MS) sittingN++;

  return { population, level, gyro, windowN: win.length, sittingN, baseN: baseSolves.length, levers: rankLevers(levers, options.rankBy), stages };
}

/** The lever a verdict item id belongs to (null: none). */
export function leverOfVerdict(itemId: string): LeverId | null {
  for (const def of LEVERS) if (def.verdictIds.some((v) => itemId === v || itemId.startsWith(`${v}:`))) return def.id;
  return null;
}

/**
 * The Session focus card's lever: the top one (ranked by your best quarter)
 * if it is worth FOCUS_MIN_MS a solve; the one shown before (`keepId`) stays
 * while it is worth FOCUS_KEEP_SHARE of the top one and FOCUS_MIN_MS.
 */
export function pickFocus(trends: Trends | null, keepId: LeverId | null = null): Lever | null {
  if (!trends) return null;
  const ranked = rankLevers(trends.levers, "own");
  const top = ranked[0];
  if (!top || top.gainOwnMs < FOCUS_MIN_MS) return null;
  const kept = keepId ? ranked.find((l) => l.id === keepId) : undefined;
  if (kept && kept.gainOwnMs >= FOCUS_MIN_MS && kept.gainOwnMs >= FOCUS_KEEP_SHARE * top.gainOwnMs) return kept;
  return top;
}
