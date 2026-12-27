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
 *
 * Following a piece (follow.ts): only the answer counts. A slow cross is fine
 * there, it is the price of knowing where the corner is.
 */

import { FRAMES } from "@wodzik/cubecore/core";
import { judgedTime, markTime } from "../algDrill/judged";
import { cueFor, howTo, NOW } from "../practice/howTo";
import { type StopStory, placeText, stopOf } from "./stops";
import { followText } from "./follow";
import { crossPart, isXCross, pairText, watchFor } from "./firstPair";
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

export type Miss = "gaveUp" | "hint" | "late" | "moves" | "idea" | "pause" | "wait" | "second" | "place";

type Judged = Pick<TrainerAttempt, "overhead" | "longestPauseMs" | "hintUsed" | "isDNF" | "planMs" | "planSeconds" | "firstPair" | "secondPair" | "follow" | "idea">;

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
  // Stops and time are not what it is about; one turn more only with the idea, where the cross needs it.
  if (a.idea) return a.overhead > 1 ? [...out, "moves"] : a.overhead === 1 && a.idea.needed && !a.idea.used ? [...out, "idea"] : out;
  if (a.follow) return a.follow.right ? out : [...out, "place"];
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
const count = (n: number) => `${n} ${n === 1 ? "turn" : "turns"}`;

/** "You stopped for 0.8 s at turn 4": where and how long, never why (stops.ts). `max`: the longest one still allowed, which the number must not look like. */
export function stopText(a: TrainerAttempt, max?: number): string | null {
  const s = stopOf(a);
  if (!s) return null;
  const ms = max === undefined ? sec(s.ms) : judgedTime(s.ms, max);
  return s.inside ? `Turn ${s.beforeMove}, ${s.turns[s.beforeMove - 1]}, got stuck halfway for ${ms}` : `You stopped for ${ms} at turn ${s.beforeMove}`;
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
  const said = (ms: number, max?: number) => (max === undefined ? sec(ms) : judgedTime(ms, max));
  const one = first != null ? `${capital(a.secondPair ? "the first pair" : pairText(a))} started ${said(first, a.firstPair?.maxWaitMs)} after the cross` : `XCross: ${pairText(a)} went in with the cross`;
  if (!a.secondPair) return one;
  return `${one}, and the second ${second != null ? `${first != null ? "" : "started "}${said(second, a.secondPair.maxWaitMs)} after that` : "went in with it"}`;
}

/** After an attempt: passed or not, and the one fact that decided it. `story`: of its stop, where these turns were done before. */
export function verdict(a: TrainerAttempt, mark: PassMark, story: StopStory | null = null): Verdict {
  // CMLL, OLL, PLL and the big F2L drills have no shortest solution to compare with.
  const measured = a.optimalLength > 0;
  if (a.trainMode !== "plan") {
    // only an F2L block keeps one given up: it asks for something
    if (a.isDNF) return { head: "Not passed", why: `You gave up after ${count(a.moveCount)}.`, passed: false };
    if (a.hintUsed) return { head: "Solved with help", why: "Try it once more on your own.", passed: null };
    if (a.firstPair) return { head: isXCross(a) ? "XCross" : "Done", why: `${startedText(a)}.`, passed: null };
    if (!measured) return { head: "Done", why: `${count(a.moveCount)}.`, passed: null };
    return { head: a.overhead <= 0 ? "Shortest way" : `${count(a.overhead)} over`, why: `You used ${a.moveCount}. The shortest way is ${a.optimalLength}.`, passed: null };
  }
  const [missed] = misses(a, mark);
  if (a.follow?.place && missed === "gaveUp") {
    const frame = FRAMES.find((f) => f.id === a.frameId);
    return { head: "Not passed", why: frame ? `You gave up. ${followText(a, frame)}` : "You gave up.", passed: false };
  }
  if (a.follow && missed !== "gaveUp" && missed !== "hint") {
    const frame = FRAMES.find((f) => f.id === a.frameId);
    return { head: a.follow.right ? "Right" : "Not there", why: frame ? followText(a, frame) : "", passed: a.follow.right };
  }
  // The verdict given at the time stands, even if the pass mark was changed since.
  if (a.idea && (a.passed ?? !missed)) return { head: "Passed", why: `${capital(overText(a.overhead))}.${a.idea.used ? ` ${a.idea.used} ${a.type === "cross-along" ? "did two jobs" : "brought the place first"}.` : ""}`, passed: true };
  if (a.passed ?? !missed) return { head: "Passed", why: a.firstPair ? `${startedText(a)}.` : `${story?.kind === "gone" ? "No stop any more" : "No stop"}, ${overText(a.overhead)}.`, passed: true };
  const reasons: Record<Miss, string> = {
    gaveUp: `You gave up after ${count(a.moveCount)}`,
    hint: "You looked at the solution",
    pause: stopText(a, mark.maxPauseMs) ?? "",
    wait: `${capital(pairText(a))} started ${judgedTime(a.firstPair?.waitMs ?? 0, a.firstPair?.maxWaitMs ?? 0)} after the cross, ${markTime(a.firstPair?.maxWaitMs ?? 0)} is the limit`,
    second: `${capital(pairText(a, "second"))} started ${judgedTime(a.secondPair?.waitMs ?? 0, a.secondPair?.maxWaitMs ?? 0)} after the first, ${markTime(a.secondPair?.maxWaitMs ?? 0)} is the limit`,
    moves: `${a.firstPair ? "The cross" : "It"} was ${count(a.overhead)} longer than needed`,
    idea: `It was one turn longer than needed, and ${a.type === "cross-along" ? "no turn did two jobs" : "the bottom came too late"}`,
    place: "It was somewhere else",
    late: `You started ${sec(lateMs(a))} after the limit`,
  };
  return { head: "Not passed", why: missed ? `${reasons[missed]}.` : "It missed the pass mark set at the time.", passed: false };
}

/** A plan made in less time than this, and then a stop: it was not planned to the end. A rule of thumb. */
export const SHORT_PLAN_MS = 5000;
const SHORT_PLANS = 3;

/** `a` stopped after a short look, and so did two more of the last ten tries. Repeats are planned quickly for a good reason. */
export function rushed(a: TrainerAttempt, attempts: readonly TrainerAttempt[], mark: PassMark): boolean {
  const short = (x: TrainerAttempt) => !x.isDNF && !x.follow && (x.planMs ?? Infinity) < SHORT_PLAN_MS && misses(x, mark).includes("pause");
  const tries = attempts.filter((x) => x.type === a.type && x.trainMode === "plan" && !x.retry && x.endedAt <= a.endedAt).slice(-10);
  return !a.retry && short(a) && tries.filter(short).length >= SHORT_PLANS;
}

/** What to do with that: one thing for the next attempt. `short`: it is one of several planned too briefly (`rushed`). `story`: what is known of its stop. */
export function advice(a: TrainerAttempt, mark: PassMark, short = false, story: StopStory | null = null): string | null {
  if (a.trainMode !== "plan") return null;
  const missed = misses(a, mark);
  if (missed.includes("gaveUp") && !a.follow?.place) return NOW.toTheEnd;
  if (missed.includes("hint")) return NOW.planAgain;
  if (missed.includes("place") || missed.includes("gaveUp")) return a.follow?.asked === "edge" ? NOW.followEdge : NOW.followCorner;
  const s = missed.includes("pause") ? stopOf(a) : null;
  if (s) {
    if (s.inside) return NOW.halfway;
    if (story?.kind === "hands") return NOW.hands(placeText(s));
    if (story?.kind === "again") return NOW.onceMore(s.beforeMove);
    return short ? NOW.lookLonger((a.planMs ?? 0) / 1000) : NOW.sameTurns;
  }
  if (missed.includes("wait")) return watchFor(a) ?? cueFor({ id: "first-pair" });
  if (missed.includes("second")) return watchFor(a, "second") ?? cueFor({ id: "second-pair" });
  if (missed.includes("moves")) return howTo({ id: "cross-moves" }).how[0];
  if (missed.includes("late")) return NOW.halfTime;
  return null;
}
