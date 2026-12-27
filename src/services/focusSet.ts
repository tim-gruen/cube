/**
 * The focus set in progress: one at a time, in localStorage, so a reload or
 * another tab of the app continues it. The Solve page feeds it each finished
 * solve; the coach (or anything else) starts one with `start` and follows it
 * with `subscribe`. All rules and numbers are in logic/focusSet.
 *
 *   start({ goal: "f2l_stops", solves: 8, source: "coach" })
 *   current()      the set, also an ended one until it is dismissed; endedAt says which
 *   subscribe(fn)  called after every change; returns the unsubscribe
 *   stop()         gives it up; the solves stay
 *
 * A timer block of the coach's plan runs as a set too (`startBlockSet`, called
 * by services/coachPlan). Its results are not collected here: each time a
 * solve is added, deleted or left out, the plan says which solves are the
 * block's (`blockSolvesFrom`) and they are judged by its own rule, so the dots
 * and the plan always say the same about the same solves.
 *
 * The snapshot object only changes when the set does, so it can feed
 * useSyncExternalStore directly.
 */

import { eligibleFacts } from "../hooks/useSolveInsights";
import { MARK_WINDOW, addSolve, blockSet, createSet, type FocusSet, parseSet, removeSolve, summarise, withBlockSolves } from "../logic/focusSet/focusSet";
import { type FocusGoal, type JudgedFacts, goalById, goalNow } from "../logic/focusSet/goals";
import { longestStop } from "../logic/coach/progress";
import { median } from "../logic/insights/baselines";
import { type Level } from "../logic/insights/levels";
import { trendPopulation } from "../logic/insights/trends";
import { type SolveFacts, TURN_ALLOWANCE_MS } from "../logic/insights/types";
import { type CoachRow, type StoredBlock } from "../logic/coach/types";
import { rowOfSolve } from "./coachData";
import { getSolves } from "./solveStore";

const KEY = "nact_focus_set";
/** The mark each goal is at, so the next set goes on from there. */
const MARKS_KEY = "nact_focus_marks";
/** A mark older than this says nothing about today. */
const MARK_KEPT_MS = 14 * 24 * 3600 * 1000;

const listeners = new Set<() => void>();
let set: FocusSet | null | undefined;

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: the set still runs, it just will not survive a reload
  }
}

/** The set before this one: its last solve is still on show when the coach has already begun the next. */
let before: FocusSet | null = null;
function put(next: FocusSet | null): void {
  if (next === set) return;
  if (set && set.id !== next?.id) before = (set.block && counted(set)) ?? set;
  set = next;
  write(KEY, next);
  listeners.forEach((fn) => fn());
}

/** Reads the store again: another tab changed it (and what a page reload does). */
export function rereadFocusSet(): void {
  set = undefined;
  listeners.forEach((fn) => fn());
}
if (typeof window !== "undefined") window.addEventListener("storage", (e) => e.key === KEY && rereadFocusSet());

export function current(): FocusSet | null {
  if (set === undefined) set = parseSet(read(KEY));
  return set;
}

/** The set a solve was judged in: the one in progress, or the one just before it. */
export function setOf(solveId: string): FocusSet | null {
  const has = (s: FocusSet | null) => (s?.results.some((r) => r.solveId === solveId) ? s : null);
  return has(current()) ?? has(before);
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The recent solves of the kind the user does now (what marks are taken from). */
export function recentFacts(): JudgedFacts[] {
  const all = eligibleFacts();
  const pop = trendPopulation(all);
  return all.filter((f) => f.population === pop && !f.isDNF).sort((a, b) => b.endedAt - a.endedAt).map((f, i) => (i < MARK_WINDOW ? withStop(f) : f));
}
/** With the longest stop of its F2L, by the same reading as a block of the plan. Read only when it is asked for: most callers want the times. */
function withStop(f: SolveFacts): JudgedFacts {
  let ms: number | null | undefined;
  return Object.defineProperty({ ...f }, "f2lStop", {
    get: () => {
      if (ms !== undefined) return ms;
      const record = getSolves().find((s) => s.id === f.id);
      const stop = record && rowOfSolve(record);
      const longest = stop && longestStop(stop);
      return (ms = longest ? longest.ms + TURN_ALLOWANCE_MS : null);
    },
  });
}

type Marks = Record<string, { mark: number; at: number }>;
/** The mark a goal's next set starts at, if one was done lately. */
export function keptMark(goalId: string, now = Date.now()): number | null {
  const m = (read<Marks>(MARKS_KEY) ?? {})[goalId];
  return m && Number.isFinite(m.mark) && now - m.at < MARK_KEPT_MS ? m.mark : null;
}

export interface StartOptions {
  /** A goal's id (logic/focusSet/goals.ts), or a goal of the caller's own. */
  goal: string | FocusGoal;
  /** Judged solves; default 8. */
  solves?: number;
  /** The mark in ms; default: where the last set left it, else from the recent solves. */
  mark?: number;
  /** The goal the user works towards (services/goalLevel). */
  level: Level;
  source?: string;
}

const usualMs = (recent: readonly SolveFacts[]) => (recent.length >= 5 ? median(recent.slice(0, 50).map((f) => f.timeMs)) : null);

export interface BlockSolve {
  id: string;
  timeMs: number;
  row: CoachRow | null;
}
let solvesOfBlock: (blockId: string) => readonly BlockSolve[] | null = () => null;
/** Where a block's solves come from, oldest first; null: no such block today. (coachPlan calls this; it imports this file, not the other way round.) */
export function blockSolvesFrom(fn: typeof solvesOfBlock): void {
  solvesOfBlock = fn;
}
/** The block's set over its solves; null: the block is gone. */
function counted(s: FocusSet): FocusSet | null {
  const solves = solvesOfBlock(s.block!.id);
  return solves && withBlockSolves(s, solves, Date.now());
}

/** The set of a plan's timer block, begun or gone on with. A block of normal solves has none, and ends one that runs. */
export function startBlockSet(block: StoredBlock, level: Level): void {
  if (current()?.block?.id === block.id) return;
  const s = blockSet(block, { id: crypto.randomUUID(), level, usualMs: usualMs(recentFacts()) });
  put(s && counted(s));
}

/** Starts a set (a running one is replaced). Null: no such goal. */
export function start({ goal, solves, mark, level, source }: StartOptions): FocusSet | null {
  const asked = typeof goal === "string" ? goalById(goal) : goal;
  if (!asked) return null;
  const g = goalNow(asked);
  // the mark was for the other goal
  if (g !== asked) mark = undefined;
  const recent = recentFacts();
  const now = Date.now();
  const next = createSet({
    id: crypto.randomUUID(),
    goal: g,
    level,
    recent,
    startedAt: now,
    size: solves,
    mark: mark ?? keptMark(g.id, now) ?? undefined,
    usualMs: usualMs(recent),
    source,
  });
  put(next);
  return next;
}

/** Ends the set without a result, or puts an ended one away. */
export function stop(): void {
  if (current()) put(null);
}

/** A finished solve that counts. An ended set still on show gives way to it. */
export function recordFocusSolve(f: SolveFacts): void {
  const s = current();
  if (!s) return;
  if (s.endedAt !== null) return put(null);
  if (s.block) return put(counted(s));
  const now = Date.now();
  const next = addSolve(s, withStop(f), now);
  if (next.endedAt !== null) write(MARKS_KEY, { ...(read<Marks>(MARKS_KEY) ?? {}), [next.goal]: { mark: summarise(next).nextMark, at: now } });
  put(next);
}

/** A solve moved to another session, or counted again: a block's set follows the plan's count. */
export function focusSolvesChanged(): void {
  const s = current();
  if (s?.block) put(counted(s));
}

/** A solve deleted, or marked as not to count (once the solves say so). */
export function forgetFocusSolve(solveId: string): void {
  const s = current();
  if (s) put(s.block ? counted(s) : removeSolve(s, solveId));
}
