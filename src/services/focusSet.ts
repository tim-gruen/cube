/**
 * The focus set in progress: one at a time, in localStorage, so a reload or
 * another tab of the app continues it. The Solve page feeds it each finished
 * solve; the coach (or anything else) starts one with `start` and follows it
 * with `subscribe`. All rules and numbers are in logic/focusSet.
 *
 *   start({ goal: "f2l_flow", solves: 8, source: "coach" })
 *   current()      the set, also an ended one until it is dismissed; endedAt says which
 *   subscribe(fn)  called after every change; returns the unsubscribe
 *   stop()         gives it up; the solves stay
 *
 * The snapshot object only changes when the set does, so it can feed
 * useSyncExternalStore directly.
 */

import { eligibleFacts } from "../hooks/useSolveInsights";
import { addSolve, createSet, type FocusSet, parseSet, removeSolve, summarise } from "../logic/focusSet/focusSet";
import { type FocusGoal, goalById } from "../logic/focusSet/goals";
import { median } from "../logic/insights/baselines";
import { type Level } from "../logic/insights/levels";
import { trendPopulation } from "../logic/insights/trends";
import type { SolveFacts } from "../logic/insights/types";
import { goalLevel } from "./goalLevel";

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

function put(next: FocusSet | null): void {
  if (next === set) return;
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

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The recent solves of the kind the user does now (what marks are taken from). */
export function recentFacts(): SolveFacts[] {
  const all = eligibleFacts();
  const pop = trendPopulation(all);
  return all.filter((f) => f.population === pop && !f.isDNF).sort((a, b) => b.endedAt - a.endedAt);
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
  level?: Level;
  source?: string;
}

/** Starts a set (a running one is replaced). Null: no such goal. */
export function start({ goal, solves, mark, level = goalLevel(), source }: StartOptions): FocusSet | null {
  const g = typeof goal === "string" ? goalById(goal) : goal;
  if (!g) return null;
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
    usualMs: recent.length >= 5 ? median(recent.slice(0, 50).map((f) => f.timeMs)) : null,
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
  const now = Date.now();
  const next = addSolve(s, f, now);
  if (next.endedAt !== null) write(MARKS_KEY, { ...(read<Marks>(MARKS_KEY) ?? {}), [next.goal]: { mark: summarise(next).nextMark, at: now } });
  put(next);
}

/** A solve deleted, or marked as not to count. */
export function forgetFocusSolve(solveId: string): void {
  const s = current();
  if (s) put(removeSolve(s, solveId));
}
