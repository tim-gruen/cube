/**
 * What the F2L drills say: the task, the number the block judges, and one fact.
 *
 * Only what this one F2L shows. Whether something is a habit is for many of
 * them (f2lPatterns).
 *
 * Pure.
 */

import { judgedTime, markTime, overTime } from "../algDrill/judged";
import type { TrainerAttempt } from "../../types/trainer";
import { writtenTurns } from "../f2lPatterns/good";
import { SLOT_WORDS } from "../f2lPatterns/held";
import type { PairSlot } from "../lookahead/turns";
import { type CaseItem, type Schedule, itemKey } from "./schedule";
import { type PairRead, mostWasteful, pairName } from "./read";
import { type StopKind, type StopMark, TREND_EVERY, evenLimit, judgeStops, stopTrend } from "./stops";

/** What the block judges. `max`: ms, or turns; "stops": the longest stop inside a pair, and `even` the usual time between two turns (stops.ts). */
export interface F2lMark {
  mark: "time" | "moves" | "stops";
  max: number;
  even?: number;
}
const stopMark = (m: F2lMark): StopMark => ({ max: m.max, even: m.even ?? evenLimit(null) });
const ALL: PairSlot[] = ["FR", "FL", "BR", "BL"];
const SIDES: [string, PairSlot[]][] = [["back", ["BR", "BL"]], ["front", ["FR", "FL"]], ["right", ["FR", "BR"]], ["left", ["FL", "BL"]]];

/** "Solve both back pairs." */
export function taskText(slots: readonly string[]): string {
  const mine = ALL.filter((s) => slots.includes(s));
  if (mine.length === 4) return "Solve all four pairs.";
  if (mine.length === 1) return `Solve the ${SLOT_WORDS[mine[0]]} pair.`;
  if (mine.length === 3) return `Solve all pairs but the ${SLOT_WORDS[ALL.find((s) => !mine.includes(s))!]} one.`;
  const side = SIDES.find(([, two]) => two.every((s) => mine.includes(s)));
  return side ? `Solve both ${side[0]} pairs.` : `Solve the ${SLOT_WORDS[mine[0]]} and the ${SLOT_WORDS[mine[1]]} pair.`;
}
/** Never on two lines. */
const nb = (s: string) => s.replace(" ", "\u00a0");
const s1 = (ms: number) => `${(ms / 1000).toFixed(1)}\u00a0s`;
export const turnsText = (n: number) => `${n} ${n === 1 ? "turn" : "turns"}`;
/** What counts, under the task. */
export const markText = (m: F2lMark | null): string => (!m ? "" : m.mark === "stops" ? `No stop over ${nb(markTime(m.max))} inside a pair. Look as long as you like before its first turn, then turn it evenly.` : m.mark === "moves" ? `In at most ${turnsText(m.max)}. No clock, take your time.` : `In less than ${nb(markTime(m.max))}.`);

export interface F2lResultText {
  /** The large number: what the block judges. */
  big: string;
  passed: boolean | null;
  /** "1 more than 46". */
  why: string;
}
export function resultText(a: Pick<TrainerAttempt, "timeMs" | "moveCount" | "hintUsed" | "isDNF" | "pairStops">, m: F2lMark | null): F2lResultText {
  if (m?.mark === "stops") return stopResult(a, stopMark(m));
  const byTurns = m?.mark === "moves";
  const big = byTurns ? turnsText(a.moveCount) : m ? nb(judgedTime(a.timeMs, m.max)) : s1(a.timeMs);
  if (!m) return { big, passed: null, why: `${turnsText(a.moveCount)}.` };
  const value = byTurns ? a.moveCount : a.timeMs;
  const over = value - m.max;
  if (a.hintUsed) return { big, passed: false, why: "Not passed, because you saw a solution." };
  if (over > 0) return { big, passed: false, why: byTurns ? `Not passed, ${over} more than ${m.max}.` : `Not passed, ${nb(overTime(a.timeMs, m.max))} over ${nb(markTime(m.max))}.` };
  return { big, passed: true, why: byTurns ? `Passed. At most ${m.max} counted.` : `Passed. Up to ${nb(markTime(m.max))} counted.` };
}

/** The large number is the longest time between two turns of a pair. */
function stopResult(a: Pick<TrainerAttempt, "hintUsed" | "pairStops">, m: StopMark): F2lResultText {
  const s = a.pairStops;
  if (!s) return { big: "Done", passed: null, why: "The turns of this one could not be read. It does not count." };
  const verdict = judgeStops(s, m);
  const big = nb(judgedTime(s.longestMs, m.max));
  if (a.hintUsed) return { big, passed: false, why: "Not passed, because you saw a solution." };
  if (verdict === "slow") return { big: nb(judgedTime(s.evenMs, m.even)), passed: false, why: "Not passed. That is each of your turns, too slow to show a stop." };
  return verdict === "passed" ? { big, passed: true, why: "Passed. That was your longest stop inside a pair." } : { big, passed: false, why: `Not passed, ${nb(overTime(s.longestMs, m.max))} over ${nb(markTime(m.max))}.` };
}

const WHERE: Record<StopKind, string> = { top: "You turned the top, then looked.", insert: "It was just before the pair went in.", middle: "It was in the middle of the pair." };
/** Which pair it was, by its colours, and what kind of stop. Null: nothing to say. */
export function stopFact(a: Pick<TrainerAttempt, "pairStops">, mark: F2lMark, colours: (slot: PairSlot) => string): string | null {
  const [s, m] = [a.pairStops, stopMark(mark)];
  if (!s) return null;
  const verdict = judgeStops(s, m);
  if (verdict === "slow") return `Look longer before the first turn, then turn at an easy speed: under ${nb(markTime(m.even))} a turn.`;
  if (verdict === "passed" || !s.stops.length) return null;
  const worst = s.stops.reduce((x, y) => (y.ms > x.ms ? y : x));
  const more = s.stops.filter((x) => x.ms > m.max).length - 1;
  return `You stopped in ${s.of < 2 ? "this pair" : `the ${pairName(worst.pair, s.of).toLowerCase()}`}, ${colours(worst.slot)}. ${WHERE[worst.kind]}${more > 0 ? ` ${more === 1 ? "One more pair" : `${more} more pairs`} had a stop too.` : ""}`;
}

const TREND: Record<StopKind, [where: string, now: string]> = {
  top: ["came after you had turned the top", "Decide where the pair goes before that turn."],
  insert: ["came just before the pair went in", "Once a pair is joined, put it in without a stop."],
  middle: ["came in the middle of a pair", "Decide the whole way before its first turn."],
};
/** After every fourth try of the block: what most of its stops have in common. Null: nothing yet, or nothing in common. `tries`: all of the block, this one too. */
export function trendText(tries: readonly Pick<TrainerAttempt, "pairStops">[], mark: F2lMark | null): string | null {
  if (mark?.mark !== "stops" || !tries.length || tries.length % TREND_EVERY) return null;
  const t = stopTrend(tries, mark.max);
  return t && `${t.n === t.of ? `All ${t.n}` : `${t.n} of ${t.of}`} stops so far ${TREND[t.kind][0]}. ${TREND[t.kind][1]}`;
}

/** Not up to what the block asks for; given up is that too. Without a block nothing is asked for. */
export const missedF2l = (a: Parameters<typeof resultText>[0], m: F2lMark | null): boolean => !!m && (a.isDNF || resultText(a, m).passed === false);

/** A stop this long inside a pair is worth its number. */
const STOP_WORTH_MS = 800;
/**
 * One fact about this F2L, the one the block is about. `how`: the exercise
 * (logic/practice/howTo). Null: nothing stands out.
 */
export function factText(pairs: readonly PairRead[], how: string | null): string | null {
  if (!pairs.length) return null;
  const name = (p: PairRead) => (pairs.length < 2 ? "this pair" : `the ${pairName(p.n, pairs.length).toLowerCase()}`);
  if (how === "undo-inside") {
    const back = (p: PairRead) => p.lost.reduce((a, l) => a + (l.kind === "detour" ? 0 : l.turns), 0);
    const worst = pairs.reduce((a, p) => (back(p) > back(a) ? p : a));
    return back(worst) > 0 ? `You took ${turnsText(back(worst))} back in ${name(worst)}.` : "You took nothing back.";
  }
  const stopped = pairs.reduce((a, p) => (p.stopMs > a.stopMs ? p : a));
  const stop = stopped.stopMs >= STOP_WORTH_MS ? `You stopped for ${s1(stopped.stopMs)} inside ${name(stopped)}.` : null;
  if (how === "pair-stop") return stop ?? "You did not stop inside a pair.";
  const w = mostWasteful(pairs);
  if (how !== "f2l-moves" && stop) return stop;
  if (w) return `${name(w)[0].toUpperCase()}${name(w).slice(1)} took ${turnsText(w.used)}. There is a way in ${writtenTurns(w.way!.written)}.`;
  return how === "f2l-moves" && pairs.every((p) => p.way) ? "No pair had a clearly shorter way." : null;
}

/** "Second pair: 16 turns. This does it in 8." */
export function lessonHead(p: PairRead, of: number): string {
  const n = writtenTurns(p.way!.written);
  return `${pairName(p.n, of)}: ${turnsText(p.used)}. ${p.used === n ? "This takes no more, without turning the whole cube." : `This does it in ${n}.`}`;
}

const inDays = (n: number) => (n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
/** When a case is asked again: "It comes back in 3 days." Empty: one of the others, it does not. */
export function comingText(s: Schedule, item: CaseItem): string {
  const is = (x: CaseItem) => itemKey(x) === itemKey(item);
  if (s.kept.some(is)) return "You have this one now.";
  const c = s.coming.find(is);
  return c ? `It comes back ${inDays(c.inDays)}.` : "";
}
