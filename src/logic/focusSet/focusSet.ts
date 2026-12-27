/**
 * Focus sets: a few solves with one goal and a mark each solve passes or
 * misses. The state machine and its numbers; services/focusSet.ts keeps one
 * set running and stored, goals.ts says what a set can be about.
 *
 * Marks come from the solver, not from a table: the first mark is what about
 * two in three of the recent solves already reach, a set passed at 75 % or
 * more tightens it to what two in three of its solves reached (a step at
 * least, never under the level's target), one under 40 % loosens it (practice works best while most tries succeed; research §8).
 * Guards sit at what 85 % of recent solves reach: they catch a solve slowed
 * down to hide the wait and leave normal ones alone.
 *
 * A solve that cannot be judged (a skip where the wait would have been) does
 * not count towards the set: `pass: null`, one more solve to do.
 *
 * Pure; everything in a FocusSet survives JSON.
 */

import type { Level } from "../insights/levels";
import { howTo } from "../practice/howTo";
import { quantile } from "../insights/trends";
import { type SolveFacts, TURN_ALLOWANCE_MS } from "../insights/types";
import { solveTry } from "../coach/progress";
import type { BlockSpec, CoachRow, SolveMark, StoredBlock } from "../coach/types";
import { type FocusGoal, goalById, guardTarget, type Measure, MEASURES, type MeasureId } from "./goals";

export const FOCUS_SET_VERSION = 1;
export const SET_SIZE = 8;
/** Recent solves the marks are taken from. */
export const MARK_WINDOW = 25;
const MIN_FOR_MARK = 5;
const STEP_MS = 100;
export const TIGHTEN_AT = 0.75;
export const LOOSEN_BELOW = 0.4;

export interface FocusRule {
  measure: MeasureId;
  /** Passed at this many ms or fewer. */
  max: number;
}

export interface FocusResult {
  solveId: string;
  timeMs: number;
  /** Null: this solve could not be judged and does not count. */
  pass: boolean | null;
  /** The first rule's measure (ms). */
  value: number | null;
  /** The guard that failed although the first rule was met. */
  missedGuard?: { measure: MeasureId; value: number; max: number };
}

export interface FocusSet {
  v: number;
  id: string;
  /** Goal id (goals.ts, or the caller's own). */
  goal: string;
  title: string;
  cue: string;
  /** The first rule is the goal, the rest are guards. */
  rules: FocusRule[];
  /** Judged solves to do. */
  size: number;
  /** The mark never goes below this. */
  target: number;
  startedAt: number;
  endedAt: number | null;
  results: FocusResult[];
  /** The solver's usual time when it started (ms), for the summary. */
  usualMs: number | null;
  /** Who started it, for the caller ("solve", "coach"). */
  source: string;
  /** A block of the coach's plan: its solves are judged and counted by the plan's own rule (blockResults). */
  block?: { id: string; spec: SolveSpec; need: number };
}
type SolveSpec = Extract<BlockSpec, { type: "solves" }>;

/** The coach measures a wait over the turn allowance; here it is the whole gap between two turns. */
const GAP_MARKS: readonly SolveMark[] = ["first_pair", "f2l_flow", "last_layer"];
const shownMs = (spec: Pick<SolveSpec, "mark">, ms: number) => ms + (GAP_MARKS.includes(spec.mark) ? TURN_ALLOWANCE_MS : 0);
/** Where a mark stops tightening, as the plan stores it (over the allowance). */
export const markTarget = (goal: FocusGoal, level: Level): number => goal.target(level) - shownMs({ mark: goal.id as SolveMark }, 0);
/** What a timer block asks of each solve, in the words its set has on the Solve page; null: nothing. */
export function blockTitle(spec: SolveSpec): string | null {
  const goal = goalById(spec.mark);
  return goal && goal.title.replace("{mark}", sayValue(goal.measure, shownMs(spec, spec.maxMs)));
}

/** The set of a timer block, empty; null: a block of normal solves, or one with a mark no goal is about. */
export function blockSet(b: Pick<StoredBlock, "id" | "spec" | "target" | "need" | "startedAt"> & Partial<Pick<StoredBlock, "how" | "why" | "skill">>, x: { id: string; level: Level; usualMs: number | null }): FocusSet | null {
  const goal = b.spec.type === "solves" ? goalById(b.spec.mark) : null;
  if (b.spec.type !== "solves" || !goal || b.startedAt === null) return null;
  const s = createSet({ ...x, goal: { ...goal, guards: [] }, recent: [], startedAt: b.startedAt, size: b.target, mark: shownMs(b.spec, b.spec.maxMs), source: "coach" });
  // the entry the block trains; the solves after a drill have its cue as their reason (coach/plan)
  const cue = b.how ? howTo(b.how).cue : b.skill?.startsWith("solves") && b.why ? b.why : s.cue;
  return { ...s, cue, block: { id: b.id, spec: b.spec, need: b.need } };
}

/** A block's set over these solves, oldest first: always the whole list again, so it cannot drift from the plan's count. */
export function withBlockSolves(s: FocusSet, solves: readonly { id: string; timeMs: number; row: CoachRow | null }[], now: number): FocusSet {
  const results: FocusResult[] = [];
  let left = s.size;
  for (const x of solves) {
    if (left === 0) break;
    const { value, pass } = solveTry(s.block!.spec, x.row);
    results.push({ solveId: x.id, timeMs: x.timeMs, pass, value: value === null ? null : shownMs(s.block!.spec, value) });
    if (pass !== null) left--;
  }
  return { ...s, results, endedAt: left === 0 ? (s.endedAt ?? now) : null };
}

const roundUp = (ms: number, step: number) => Math.ceil(ms / step) * step;
/** "0.9 s". */
export const markText = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
/** A value of this measure: "0.9 s", "38 turns". */
export const sayValue = (m: MeasureId, x: number) => (MEASURE_UNIT(m) === "turns" ? `${Math.round(x)} turns` : markText(x));
const MEASURE_UNIT = (m: MeasureId) => (MEASURES[m] as Measure).unit;

const valuesOf = (m: MeasureId, recent: readonly SolveFacts[]) =>
  [...recent]
    .filter((f) => !f.isDNF)
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, MARK_WINDOW)
    .flatMap((f) => {
      const v = MEASURES[m].value(f);
      return v === null ? [] : [v];
    });

/** The mark to start with: what two in three recent solves reach, never under the target. Without a history, half as much again as the target. */
export function startMark(goal: Pick<FocusGoal, "measure" | "target">, level: Level, recent: readonly SolveFacts[]): number {
  const target = goal.target(level);
  const xs = valuesOf(goal.measure, recent);
  return Math.max(target, roundUp(xs.length >= MIN_FOR_MARK ? quantile(xs, 0.66) : target * 1.5, STEP_MS));
}

/** The guards' marks; one without a history or a target is left out. */
export function guardRules(guards: readonly MeasureId[], level: Level, recent: readonly SolveFacts[]): FocusRule[] {
  return guards.flatMap((measure) => {
    const xs = valuesOf(measure, recent);
    const t = xs.length >= MIN_FOR_MARK ? quantile(xs, 0.85) : null;
    const max = t ?? (guardTarget(measure, level) ?? 0) * 1.5;
    return max > 0 ? [{ measure, max: roundUp(max, STEP_MS) }] : [];
  });
}

export interface NewSet {
  id: string;
  goal: FocusGoal;
  level: Level;
  recent: readonly SolveFacts[];
  startedAt: number;
  size?: number;
  /** The mark, when it is already known (the next set after one). */
  mark?: number;
  usualMs?: number | null;
  source?: string;
}

export function createSet({ id, goal, level, recent, startedAt, size = SET_SIZE, mark, usualMs = null, source = "solve" }: NewSet): FocusSet {
  const max = mark ?? startMark(goal, level, recent);
  return {
    v: FOCUS_SET_VERSION,
    id,
    goal: goal.id,
    title: goal.title.replace("{mark}", sayValue(goal.measure, max)),
    cue: goal.cue,
    rules: [{ measure: goal.measure, max }, ...guardRules(goal.guards, level, recent)],
    size: Math.max(1, Math.round(size)),
    target: goal.target(level),
    startedAt,
    endedAt: null,
    results: [],
    usualMs,
    source,
  };
}

/** One solve against the rules. */
export function judge(rules: readonly FocusRule[], f: SolveFacts): Omit<FocusResult, "solveId" | "timeMs"> {
  const [first, ...guards] = rules;
  const value = MEASURES[first.measure].value(f);
  if (value === null) return { pass: null, value: null };
  if (value > first.max) return { pass: false, value };
  for (const g of guards) {
    const v = MEASURES[g.measure].value(f);
    if (v !== null && v > g.max) return { pass: false, value, missedGuard: { measure: g.measure, value: v, max: g.max } };
  }
  return { pass: true, value };
}

export const judged = (s: FocusSet): FocusResult[] => s.results.filter((r) => r.pass !== null);

/** The set with this solve in it (once), ended when it was the last one. An ended set stays as it is. */
export function addSolve(s: FocusSet, f: SolveFacts, now: number): FocusSet {
  if (s.endedAt !== null || s.results.some((r) => r.solveId === f.id)) return s;
  const next = { ...s, results: [...s.results, { solveId: f.id, timeMs: f.timeMs, ...judge(s.rules, f) }] };
  return judged(next).length >= s.size ? { ...next, endedAt: now } : next;
}

/** Without this solve (deleted, or not to count); a set that was full is open again. */
export function removeSolve(s: FocusSet, solveId: string): FocusSet {
  if (!s.results.some((r) => r.solveId === solveId)) return s;
  const next = { ...s, results: s.results.filter((r) => r.solveId !== solveId) };
  return { ...next, endedAt: judged(next).length >= s.size ? s.endedAt : null };
}

export interface FocusSummary {
  passed: number;
  of: number;
  /** The mean of the judged solves' times; null: none. */
  averageMs: number | null;
  /** averageMs − usualMs. */
  againstUsualMs: number | null;
  /** The mark for another set of the same goal, and why. */
  nextMark: number;
  step: "tighter" | "same" | "looser";
  /** Passed well at the target: nothing left to tighten. */
  reached: boolean;
}

export function summarise(s: FocusSet): FocusSummary {
  const rs = judged(s);
  const passed = rs.filter((r) => r.pass).length;
  const rate = rs.length ? passed / rs.length : 0;
  const averageMs = rs.length ? rs.reduce((a, r) => a + r.timeMs, 0) / rs.length : null;
  const mark = s.rules[0].max;
  const good = rs.length > 0 && rate >= TIGHTEN_AT;
  // A step alone left a mark nobody could miss when the set was far under it.
  const reached = quantile(rs.flatMap((r) => r.value ?? []), 0.66);
  const nextMark = good ? Math.max(s.target, Math.min(mark - STEP_MS, roundUp(reached, STEP_MS))) : rs.length > 0 && rate < LOOSEN_BELOW ? mark + STEP_MS : mark;
  return {
    passed,
    of: rs.length,
    averageMs,
    againstUsualMs: averageMs !== null && s.usualMs !== null ? averageMs - s.usualMs : null,
    nextMark,
    step: nextMark < mark ? "tighter" : nextMark > mark ? "looser" : "same",
    reached: good && mark <= s.target,
  };
}

/** A stored set, or null if it is not one this version can continue (an unknown measure would judge nothing). */
export function parseSet(x: unknown): FocusSet | null {
  const s = x as FocusSet | null;
  if (!s || typeof s !== "object" || s.v !== FOCUS_SET_VERSION) return null;
  if (typeof s.id !== "string" || typeof s.goal !== "string" || typeof s.title !== "string" || !Number.isFinite(s.size) || !Number.isFinite(s.target)) return null;
  if (!Array.isArray(s.results) || !Array.isArray(s.rules) || !s.rules.length) return null;
  if (!s.rules.every((r) => r && r.measure in MEASURES && Number.isFinite(r.max))) return null;
  return s;
}

/** How much a goal could give back: the usual value over the level's target (ms), 0 at or under it. Null: too little history. */
export function room(goal: Pick<FocusGoal, "measure" | "target">, level: Level, recent: readonly SolveFacts[]): number | null {
  const xs = valuesOf(goal.measure, recent);
  return xs.length >= MIN_FOR_MARK ? Math.max(0, quantile(xs, 0.5) - goal.target(level)) : null;
}

/** The goals, the one with the most room first; the Session focus lever's goal wins when it has any. */
export function rankGoals(goals: readonly FocusGoal[], level: Level, recent: readonly SolveFacts[], lever: string | null = null): FocusGoal[] {
  const score = (g: FocusGoal) => {
    const r = room(g, level, recent) ?? 0;
    return r > 0 && lever && g.levers.includes(lever) ? r + 1e6 : r;
  };
  return goals.map((g, i) => ({ g, i, s: score(g) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.g);
}
