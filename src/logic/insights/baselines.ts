/**
 * Baselines — what is usual for this user (spec 4.4): medians and MADs over
 * the newest BASELINE_WINDOW earlier solves of the same population, per
 * unit, per group, per idle category, per AUF, and over the newest
 * CASE_WINDOW occurrences of each OLL / PLL case. A solve is never in its
 * own baseline; DNFs and broken units are left out, and so are skipped
 * units (an OLL / PLL / pair skip is luck, not speed — a group with one is
 * no sample either) and units with an F2L pair mistake (from the unit
 * baselines only). An xcross (UnitFacts.xcross) is no skip, but its cross
 * holds a pair too: neither its cross nor its F2L is a sample (review A2).
 * A PLL skip's final AUF waits for the skip to be seen: no sample of the
 * usual final AUF (review A3).
 *
 * Rotations (gyroscope solves, SolveFacts.rotation): a regrip's waiting is
 * its own idle category there, taken out of the cross / F2L pauses. So that
 * like is compared with like (`rotations`: the solve judged has rotation
 * data), those pauses and "rotation" come from the earlier solves WITH
 * rotation data only (the newest BASELINE_WINDOW of them); a solve without
 * gyro is compared on the pauses as it counts them — rotations included
 * (idleValue), from every solve.
 *
 * Pure — computed from SolveFacts whenever shown (microseconds).
 */

import {
  BAD_MADS,
  BASELINE_WINDOW,
  type Baselines,
  CASE_WINDOW,
  DEFAULT_FLOOR_MS,
  GOOD_MADS,
  IDLE_CATEGORIES,
  MIN_SAMPLES,
  STAGE_FLOOR_MS,
  type IdleCategory,
  type Metric,
  ROTATION_FROM,
  METRICS,
  type SolveFacts,
  type Stat,
  type UnitFacts,
} from "./types";

/** Median; an even count gives the mean of the two middle values, rounded. 0 for none. */
export function median(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
}

/** Median and (unscaled) median absolute deviation. */
export function stat(xs: readonly number[]): Stat {
  const m = median(xs);
  return { median: m, mad: median(xs.map((x) => Math.abs(x - m))), n: xs.length };
}

/** A skipped unit: reached with nothing to do (its case is "skip", or it has no moves of its own — not a pair done in an xcross). */
export const isSkip = (u: UnitFacts) => u.reached && !u.xcross && (u.case?.name === "skip" || u.startMove === null);

/** A unit that counts for a baseline: reached, has moves, did not break, not a skip, not part of an xcross. */
export const usable = (u: UnitFacts) => u.reached && u.startMove !== null && !u.broken && u.case?.name !== "skip" && !u.xcross;

/** PLL's final AUF after a PLL skip: its turns are all the unit's, its cost includes seeing the skip (aufGaps). */
export const skipAuf = (u: UnitFacts) => !!u.auf?.post && u.auf.post.turns === u.rawMoves;

export type GroupSums = Record<Metric, number> & { ok: boolean; units: UnitFacts[] };

/** A group's units summed; `ok`: all of them reached, none broke, none was a skip or part of an xcross, at least one has moves. */
export function groupOf(f: SolveFacts, group: string): GroupSums {
  const us = f.units.filter((u) => u.group === group);
  const ok = us.length > 0 && us.every((u) => u.reached && !u.broken && !isSkip(u) && !u.xcross) && us.some((u) => u.startMove !== null);
  const sum = (k: Metric) => us.reduce((a, u) => a + (u[k] ?? 0), 0);
  return { ok, units: us, totalMs: sum("totalMs"), lookMs: sum("lookMs"), aufMs: sum("aufMs"), pauseMs: sum("pauseMs"), turnMs: sum("turnMs"), moves: sum("moves") };
}

/** "an OLL skip" / "a PLL skip" / "an LL skip" — the solve's last-layer skip, if any. */
export function skipOf(f: SolveFacts): "an OLL skip" | "a PLL skip" | "an LL skip" | null {
  const oll = f.units.find((u) => u.id === "oll");
  const pll = f.units.find((u) => u.id === "pll");
  const o = !!oll && isSkip(oll);
  const p = !!pll && pll.reached && (pll.case?.name === "skip" || (pll.startMove === null && !o));
  if (o && (p || (pll?.reached && pll.startMove === null))) return "an LL skip";
  if (o) return "an OLL skip";
  if (p) return "a PLL skip";
  return null;
}

/** Whether a solve's value of an idle category is a fair sample (its steps were done, none broke). */
export function idleSample(f: SolveFacts, c: IdleCategory): boolean {
  const g = (id: string) => groupOf(f, id).ok;
  switch (c) {
    case "cross_pause":
      return g("cross");
    case "f2l_between":
    case "f2l_inside":
      return g("f2l");
    case "oll_recog":
      return g("oll");
    case "pll_recog":
      return g("pll");
    case "ll_inside":
    case "auf":
      return g("oll") && g("pll");
    case "rotation":
      return !!f.rotation && g("cross") && g("f2l");
    default:
      return true;
  }
}

/**
 * A solve's idle ms of a category. `withRotation`: a cross / F2L pause with the
 * regrips' waiting put back (as a solve without rotation data counts it).
 */
export function idleValue(f: SolveFacts, c: IdleCategory, withRotation = false): number {
  const v = f.budget.idle[c as keyof SolveFacts["budget"]["idle"]] ?? 0;
  return withRotation ? v + (f.rotation?.by[c] ?? 0) : v;
}

/**
 * `earlier`: facts of solves that ended before the one judged, any order, any population.
 * `rotations`: the solve judged has rotation data (its cross / F2L pauses exclude the regrips).
 * `cases`: more solves that count only for their OLL and PLL cases (solves for the cross).
 */
export function buildBaselines(population: string, earlier: readonly SolveFacts[], options: { rotations?: boolean; cases?: readonly SolveFacts[] } = {}): Baselines {
  const all = earlier.filter((f) => f.population === population && !f.isDNF).sort((a, b) => b.endedAt - a.endedAt); // newest first
  const win = all.slice(0, BASELINE_WINDOW);
  const gyroWin = all.filter((f) => f.rotation).slice(0, BASELINE_WINDOW);
  const unitIds = [...new Set(win.flatMap((f) => f.units.map((u) => u.id)))];
  const groupIds = [...new Set(win.flatMap((f) => f.units.map((u) => u.group)))];
  const units: Baselines["units"] = {};
  for (const id of unitIds) {
    const us = win.map((f) => f.units.find((u) => u.id === id)).filter((u): u is UnitFacts => !!u && usable(u) && !u.pairMistake);
    units[id] = Object.fromEntries(METRICS.map((k) => [k, stat(us.map((u) => u[k] ?? 0))])) as Record<Metric, Stat>;
  }
  const groups: Baselines["groups"] = {};
  for (const id of groupIds) {
    const gs = win.map((f) => groupOf(f, id)).filter((g) => g.ok);
    groups[id] = {
      ...(Object.fromEntries(METRICS.map((k) => [k, stat(gs.map((g) => g[k]))])) as Record<Metric, Stat>),
      bestTotalMs: gs.length ? Math.min(...gs.map((g) => g.totalMs)) : null,
    };
  }
  const idle: Baselines["idle"] = {};
  for (const c of IDLE_CATEGORIES) {
    const split = ROTATION_FROM.includes(c);
    if (split && options.rotations) idle[c] = stat(gyroWin.filter((f) => idleSample(f, c)).map((f) => idleValue(f, c)));
    else idle[c] = stat(win.filter((f) => idleSample(f, c)).map((f) => idleValue(f, c, split)));
  }
  if (options.rotations) idle.rotation = stat(gyroWin.filter((f) => idleSample(f, "rotation")).map((f) => idleValue(f, "rotation")));
  const cases: Baselines["cases"] = {};
  const seen = new Map<string, UnitFacts[]>();
  const extra = (options.cases ?? []).filter((f) => f.population === population && !f.isDNF);
  for (const f of extra.length ? [...all, ...extra].sort((a, b) => b.endedAt - a.endedAt) : all)
    for (const u of f.units) {
      if (!usable(u) || !u.case || (u.case.kind !== "oll" && u.case.kind !== "pll") || u.case.name === "skip" || u.case.name === "other") continue;
      const key = `${u.case.kind}:${u.case.name}`;
      const list = seen.get(key) ?? [];
      if (list.length < CASE_WINDOW) list.push(u);
      seen.set(key, list);
    }
  for (const [key, list] of seen) cases[key] = { look: stat(list.map((u) => u.lookMs)), total: stat(list.map((u) => u.totalMs)) };
  const aufSample = (x: "oll" | "pll" | "end") =>
    win
      .map((f) => f.units.find((u) => u.id === (x === "end" ? "pll" : x)))
      .filter((u): u is UnitFacts => !!u && !u.broken && !!u.auf && (x === "end" ? (u.auf.post?.turns ?? 0) >= 1 && !skipAuf(u) : u.auf.turns >= 1))
      .map((u) => (x === "end" ? u.auf!.post!.costMs : u.auf!.costMs));
  return {
    population,
    n: win.length,
    total: stat(win.map((f) => f.timeMs)),
    bestTimeMs: all.length ? Math.min(...all.map((f) => f.timeMs)) : null,
    units,
    groups,
    idle,
    cases,
    auf: { oll: stat(aufSample("oll")), pll: stat(aufSample("pll")), end: stat(aufSample("end")) },
  };
}

/** For judging a solve for the cross (SolveRecord.crossPractice): nothing to hold its cross and its time against, both were made easier. */
export function forPractice(b: Baselines): Baselines {
  const without = <T>(o: Record<string, T>, ...keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
  return { ...b, total: stat([]), bestTimeMs: null, units: without(b.units, "cross"), groups: without(b.groups, "cross"), idle: without(b.idle, "cross_pause") };
}

export type Tone = "neutral" | "fast" | "slow" | "broken";

/** Each group's total and tone against the user's usual (slow at 2 MADs, fast at 1, both at least the stage floor). A skip or a broken unit: no delta. */
export function stageTones(f: SolveFacts, b: Baselines): { group: string; totalMs: number; deltaMs: number | null; tone: Tone }[] {
  const ids = [...new Set(f.units.map((u) => u.group))];
  return ids.map((g) => {
    const now = groupOf(f, g);
    const us = f.units.filter((u) => u.group === g);
    const totalMs = us.reduce((a, u) => a + u.totalMs, 0);
    if (us.some((u) => u.broken)) return { group: g, totalMs, deltaMs: null, tone: "broken" as const };
    const base = b.groups[g];
    if (!now.ok || !base || base.totalMs.n < MIN_SAMPLES) return { group: g, totalMs, deltaMs: null, tone: "neutral" as const };
    const d = totalMs - base.totalMs.median;
    const floor = STAGE_FLOOR_MS[g] ?? DEFAULT_FLOOR_MS;
    const slow = d >= Math.max(BAD_MADS * base.totalMs.mad, floor);
    const fast = -d >= Math.max(GOOD_MADS * base.totalMs.mad, floor);
    return { group: g, totalMs, deltaMs: d, tone: slow ? ("slow" as const) : fast ? ("fast" as const) : ("neutral" as const) };
  });
}
