/**
 * Counting the exercises of the algorithm page for a block of the coach's
 * plan: what was tried since `since`, and how many of those counted. Each try
 * is one saved TrainerAttempt, so it is counted once; the same case shown
 * again after a mistake is no new try.
 *
 * Pure.
 */

import type { TrainerAttempt } from "../../types/trainer";
import type { LastLayer } from "./alikes";

/** What is asked of an attempt here. */
type Tried = Pick<TrainerAttempt, "endedAt" | "type"> & Partial<Pick<TrainerAttempt, "retry" | "slot" | "caseName" | "passed">>;

export interface Tries {
  done: number;
  passed: number;
}

const count = (attempts: readonly Tried[], since: number, mine: (a: Tried) => boolean): Tries => {
  const list = attempts.filter((a) => a.endedAt >= since && !a.retry && mine(a));
  return { done: list.length, passed: list.filter((a) => a.passed).length };
};

/** "Say the last turn": passed when the U turn followed in one go. */
export const lastTurnTries = (attempts: readonly Tried[], since: number): Tries => count(attempts, since, (a) => a.type === "last-turn");

/** Look-alikes: passed when the right algorithm was done first. `names`: of these cases only. */
export const alikeTries = (attempts: readonly Tried[], since: number, kind: LastLayer, names?: readonly string[]): Tries =>
  count(attempts, since, (a) => a.type === "ll-alike" && a.slot === kind && (!names || names.includes(a.caseName ?? "")));

/** A few turns out of an algorithm: passed when no turn went wrong. `group`: as the algorithm page names it ("pll"). */
export const partTries = (attempts: readonly Tried[], since: number, group: string, caseName: string): Tries =>
  count(attempts, since, (a) => a.type === "alg-part" && a.slot === group && a.caseName === caseName);
