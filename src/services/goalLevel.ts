/**
 * The sub-X time the user works towards: their choice, or by default the
 * next one below the usual solve time. One setting for the analysis's level,
 * the goal line after a solve and the marks of focus sets, under the key the
 * analysis has always used, so an earlier choice still holds.
 */

import { eligibleFacts } from "../hooks/useSolveInsights";
import { median } from "../logic/insights/baselines";
import { autoLevel, type Level, LEVELS } from "../logic/insights/levels";
import { trendPopulation } from "../logic/insights/trends";

const KEY = "nact_analysis_level";
const EVENT = "nact-goal-level";

export type LevelChoice = Level | "auto";

export function readLevelChoice(): LevelChoice {
  try {
    const n = Number(localStorage.getItem(KEY));
    return (LEVELS as readonly number[]).includes(n) ? (n as Level) : "auto";
  } catch {
    return "auto";
  }
}

export function saveLevelChoice(c: LevelChoice): void {
  try {
    localStorage.setItem(KEY, String(c));
  } catch {
    // per-browser convenience only
  }
  window.dispatchEvent(new Event(EVENT));
}

export function onLevelChoice(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

/** The level in force. `usualMs`: the usual solve time if the caller has it (null: no history yet). */
export function goalLevel(usualMs?: number | null): Level {
  const c = readLevelChoice();
  if (c !== "auto") return c;
  if (usualMs !== undefined) return autoLevel(usualMs);
  const all = eligibleFacts();
  const pop = trendPopulation(all);
  const times = all.filter((f) => f.population === pop && !f.isDNF).sort((a, b) => b.endedAt - a.endedAt).slice(0, 50).map((f) => f.timeMs);
  return autoLevel(times.length >= 5 ? median(times) : null);
}
