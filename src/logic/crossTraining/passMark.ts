/**
 * The pass mark: what a coach would accept, not perfection.
 *
 * Planning is the skill, so what counts is that the plan worked: the cross
 * done, close to the shortest way, turned without a pause. Good human crosses
 * are about one move over optimal (docs/coach/01-research.md, section 4), so
 * that is allowed; optimal is not asked for. The pause allowed is at the upper
 * end of what the research gives (0.4 s), because a regrip is a pause too.
 * With a time limit set, starting after it does not pass either.
 *
 * Cross + first pair (firstPair.ts): the same for the cross, and the pair has
 * to start in time; with two pairs the second as well, counted from the end of
 * the first. An xcross passes: it is more than was asked for, so a
 * cross's number of moves is no measure for it, and there is no wait.
 */

import { longestPause } from "./execution";
import { crossPart, isXCross, pairText } from "./firstPair";
import type { TrainerAttempt } from "../../types/trainer";

export interface PassMark {
  /** Moves over the shortest solution still allowed. */
  maxOver: number;
  /** Longest wait between two turns still allowed. */
  maxPauseMs: number;
}

export const DEFAULT_PASS_MARK: PassMark = { maxOver: 1, maxPauseMs: 500 };
export const OVER_CHOICES = [0, 1, 2, 3] as const;
export const PAUSE_CHOICES = [300, 400, 500, 700] as const;

/** Starting this much after the limit still counts as in time: a turn is reported when it is finished. */
export const LATE_GRACE_MS = 500;

export type Miss = "gaveUp" | "hint" | "late" | "moves" | "pause" | "wait" | "second";

type Judged = Pick<TrainerAttempt, "overhead" | "longestPauseMs" | "hintUsed" | "isDNF" | "planMs" | "planSeconds" | "firstPair" | "secondPair">;

/** How long after the limit the first turn came (0: in time, or no limit). */
export function lateMs(a: Pick<TrainerAttempt, "planMs" | "planSeconds">): number {
  const over = a.planSeconds ? (a.planMs ?? 0) - a.planSeconds * 1000 : 0;
  return over > LATE_GRACE_MS ? over : 0;
}

/** What was missed, the part to work on first in front ([] = passed). */
export function misses(a: Judged, mark: PassMark): Miss[] {
  const out: Miss[] = [];
  if (a.isDNF) return ["gaveUp"];
  if (a.hintUsed) out.push("hint");
  const late2 = a.secondPair?.waitMs != null && a.secondPair.maxWaitMs !== undefined && a.secondPair.waitMs > a.secondPair.maxWaitMs;
  if (isXCross(a)) return late2 ? [...out, "second"] : out;
  // A stop means the plan ran out; that comes before the number of moves.
  if ((a.longestPauseMs ?? 0) > mark.maxPauseMs) out.push("pause");
  const { waitMs, maxWaitMs } = a.firstPair ?? {};
  if (waitMs != null && maxWaitMs !== undefined && waitMs > maxWaitMs) out.push("wait");
  if (late2) out.push("second");
  if (a.overhead > mark.maxOver) out.push("moves");
  if (lateMs(a) > 0) out.push("late");
  return out;
}

export const passes = (a: Judged, mark: PassMark): boolean => misses(a, mark).length === 0;

/**
 * Did it count as a pass for the level? Plan attempts carry the verdict they
 * were given. Free ones have no time pressure on purpose, so there only the
 * moves count.
 */
export function countsAsPass(a: Pick<TrainerAttempt, "passed" | "trainMode" | "overhead" | "hintUsed" | "firstPair">, mark: PassMark): boolean {
  if (a.trainMode === "plan" && a.passed !== undefined) return a.passed;
  return !a.hintUsed && (isXCross(a) || a.overhead <= mark.maxOver);
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const count = (n: number) => `${n} ${n === 1 ? "move" : "moves"}`;

/** "You paused 0.8 s before move 4" */
export function pauseText(a: TrainerAttempt): string | null {
  const p = longestPause(crossPart(a).moves);
  if (!p) return null;
  return p.inside ? `You paused ${sec(p.ms)} in the middle of move ${p.beforeMove}` : `You paused ${sec(p.ms)} before move ${p.beforeMove}`;
}

const overText = (over: number) => (over <= 0 ? "the shortest way" : `${count(over)} longer than needed`);

export interface Verdict {
  /** "Passed" / "Not passed"; free mode has no pass, so it says what happened. */
  head: string;
  /** Why, in one sentence. */
  why: string;
  passed: boolean | null;
}

/** "The green-red pair started 0.4 s after the cross", with a second pair "…, and the second 0.6 s after that". */
function startedText(a: TrainerAttempt): string {
  const [first, second] = [a.firstPair?.waitMs, a.secondPair?.waitMs];
  const one = first != null ? `${capital(a.secondPair ? "the first pair" : pairText(a))} started ${sec(first)} after the cross` : `XCross: ${pairText(a)} went in with the cross`;
  if (!a.secondPair) return one;
  return `${one}, and the second ${second != null ? `${first != null ? "" : "started "}${sec(second)} after that` : "went in with it"}`;
}

/** After an attempt: passed or not, and the one fact that decided it. */
export function verdict(a: TrainerAttempt, mark: PassMark): Verdict {
  // CMLL, OLL, PLL and the big F2L drills have no shortest solution to compare with.
  const measured = a.optimalLength > 0;
  if (a.trainMode !== "plan") {
    if (a.hintUsed) return { head: "Solved with help", why: "Try it once more on your own.", passed: null };
    if (a.firstPair) return { head: isXCross(a) ? "XCross" : "Done", why: `${startedText(a)}.`, passed: null };
    if (!measured) return { head: "Done", why: `${count(a.moveCount)}.`, passed: null };
    return { head: a.overhead <= 0 ? "Shortest way" : `${count(a.overhead)} over`, why: `You used ${a.moveCount}. The shortest way is ${a.optimalLength}.`, passed: null };
  }
  const [missed] = misses(a, mark);
  // The verdict given at the time stands, even if the pass mark was changed since.
  if (a.passed ?? !missed) return { head: "Passed", why: a.firstPair ? `${startedText(a)}.` : `No pause, ${overText(a.overhead)}.`, passed: true };
  const reasons: Record<Miss, string> = {
    gaveUp: `You gave up after ${count(a.moveCount)}`,
    hint: "You looked at the solution",
    pause: pauseText(a) ?? "",
    wait: `${capital(pairText(a))} started ${sec(a.firstPair?.waitMs ?? 0)} after the cross`,
    second: `${capital(pairText(a, "second"))} started ${sec(a.secondPair?.waitMs ?? 0)} after the first`,
    moves: `${a.firstPair ? "The cross" : "It"} was ${count(a.overhead)} longer than needed`,
    late: `You started ${sec(lateMs(a))} after the limit`,
  };
  return { head: "Not passed", why: missed ? `${reasons[missed]}.` : "It missed the pass mark set at the time.", passed: false };
}

/** What to do with that: one thing for the next attempt. */
export function advice(a: TrainerAttempt, mark: PassMark): string | null {
  if (a.trainMode !== "plan") return null;
  const missed = misses(a, mark);
  if (missed.includes("hint")) return "Plan it once more without looking.";
  const p = longestPause(crossPart(a).moves);
  if (missed.includes("pause") && p) return p.beforeMove <= 1 ? "Next time turn at half speed from the first move on, so that you need no stop." : `Before you start, know what comes after move ${p.beforeMove - 1}.`;
  if (missed.includes("wait")) return "Before you start, choose one corner of the pair and watch it while the cross goes in.";
  if (missed.includes("second")) return "Once the first pair is on its way in, stop looking at it: search for one corner of the next.";
  if (missed.includes("moves")) return "Before you start, look for two cross edges that one turn brings into place together, and begin with those.";
  if (missed.includes("late")) return "When half the time is over, stop looking for a better way and go through the one you have.";
  return null;
}
