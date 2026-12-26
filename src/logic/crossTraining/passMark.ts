/**
 * The pass mark: what a coach would accept, not perfection.
 *
 * Planning is the skill, so what counts is that the plan worked: the cross
 * done, close to the shortest way, without stopping to look. Optimal is not
 * required; two moves over with good turning beats an optimal one with a
 * stop. Looking at the answer never passes.
 */

import { longestPause } from "./execution";
import type { TrainerAttempt } from "../../types/trainer";

export interface PassMark {
  /** Moves over the shortest solution still allowed. */
  maxOver: number;
  /** Longest wait between two turns still allowed. */
  maxPauseMs: number;
}

export const DEFAULT_PASS_MARK: PassMark = { maxOver: 2, maxPauseMs: 500 };
export const OVER_CHOICES = [0, 1, 2, 3] as const;
export const PAUSE_CHOICES = [300, 400, 500, 700] as const;

export type Miss = "hint" | "moves" | "pause";

type Judged = Pick<TrainerAttempt, "overhead" | "longestPauseMs" | "hintUsed" | "isDNF">;

/** What was missed, the part to work on first in front ([] = passed). */
export function misses(a: Judged, mark: PassMark): Miss[] {
  const out: Miss[] = [];
  if (a.hintUsed || a.isDNF) out.push("hint");
  // A stop means the plan ran out; that comes before the number of moves.
  if ((a.longestPauseMs ?? 0) > mark.maxPauseMs) out.push("pause");
  if (a.overhead > mark.maxOver) out.push("moves");
  return out;
}

export const passes = (a: Judged, mark: PassMark): boolean => misses(a, mark).length === 0;

/**
 * Did it count as a pass for the level? Plan attempts carry the verdict they
 * were given. Free ones have no time pressure on purpose, so there only the
 * moves count.
 */
export function countsAsPass(a: Pick<TrainerAttempt, "passed" | "trainMode" | "overhead" | "hintUsed">, mark: PassMark): boolean {
  if (a.trainMode === "plan" && a.passed !== undefined) return a.passed;
  return !a.hintUsed && a.overhead <= mark.maxOver;
}

const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const count = (n: number) => `${n} ${n === 1 ? "move" : "moves"}`;

/** "You waited 0.8 s before move 4" */
export function pauseText(a: Pick<TrainerAttempt, "moves">): string | null {
  const p = longestPause(a.moves);
  if (!p) return null;
  return p.inside ? `You waited ${sec(p.ms)} in the middle of move ${p.beforeMove}` : `You waited ${sec(p.ms)} before move ${p.beforeMove}`;
}

const overText = (over: number) => (over <= 0 ? "the shortest way" : `${count(over)} longer than needed`);

export interface Verdict {
  /** "Passed" / "Not passed"; free mode has no pass, so it says what happened. */
  head: string;
  /** Why, in one sentence. */
  why: string;
  passed: boolean | null;
}

/** The one line after an attempt: passed or not, and why. */
export function verdict(a: TrainerAttempt, mark: PassMark): Verdict {
  // CMLL, OLL, PLL and the big F2L drills have no shortest solution to compare with.
  const measured = a.optimalLength > 0;
  if (a.trainMode !== "plan") {
    if (a.hintUsed) return { head: "Solved with help", why: "Try it once more on your own.", passed: null };
    if (!measured) return { head: "Done", why: `${count(a.moveCount)}.`, passed: null };
    return { head: a.overhead <= 0 ? "Shortest way" : `${count(a.overhead)} over`, why: `You used ${a.moveCount}. The shortest way is ${a.optimalLength}.`, passed: null };
  }
  const missed = misses(a, mark);
  // The verdict given at the time stands, even if the pass mark was changed since.
  if (a.passed ?? missed.length === 0) {
    return { head: "Passed", why: `Turned without a stop, ${overText(a.overhead)}.`, passed: true };
  }
  const over = `${count(a.overhead)} longer than needed`;
  const pause = pauseText(a);
  const why = missed.includes("hint")
    ? "You looked at the solution."
    : missed.includes("pause") && missed.includes("moves")
      ? `${pause}, and it was ${over}.`
      : missed.includes("pause")
        ? `${pause}.`
        : missed.includes("moves")
          ? `It was ${over}.`
          : "It missed the pass mark set at the time.";
  return { head: "Not passed", why, passed: false };
}

/** What to do with that: one thing for the next attempt. */
export function advice(a: TrainerAttempt, mark: PassMark): string | null {
  if (a.trainMode !== "plan") return null;
  const missed = misses(a, mark);
  if (missed.includes("hint")) return "Plan it once more without looking.";
  const p = longestPause(a.moves);
  if (missed.includes("pause") && p) return p.beforeMove <= 1 ? "Turn slower and keep going." : `Before you start, know what comes after move ${p.beforeMove - 1}.`;
  if (missed.includes("moves")) return "Look for edges that move into place together.";
  return null;
}
