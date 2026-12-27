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

/** What the block judges. `max`: ms, or turns. */
export interface F2lMark {
  mark: "time" | "moves";
  max: number;
}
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
export const markText = (m: F2lMark | null): string => (!m ? "" : m.mark === "moves" ? `In at most ${turnsText(m.max)}. No clock, take your time.` : `In less than ${nb(markTime(m.max))}.`);

export interface F2lResultText {
  /** The large number: what the block judges. */
  big: string;
  passed: boolean | null;
  /** "1 more than 46". */
  why: string;
}
export function resultText(a: Pick<TrainerAttempt, "timeMs" | "moveCount" | "hintUsed" | "isDNF">, m: F2lMark | null): F2lResultText {
  const byTurns = m?.mark === "moves";
  const big = byTurns ? turnsText(a.moveCount) : m ? nb(judgedTime(a.timeMs, m.max)) : s1(a.timeMs);
  if (!m) return { big, passed: null, why: `${turnsText(a.moveCount)}.` };
  const value = byTurns ? a.moveCount : a.timeMs;
  const over = value - m.max;
  if (a.hintUsed) return { big, passed: false, why: "Not passed, because you saw a solution." };
  if (over > 0) return { big, passed: false, why: byTurns ? `Not passed, ${over} more than ${m.max}.` : `Not passed, ${nb(overTime(a.timeMs, m.max))} over ${nb(markTime(m.max))}.` };
  return { big, passed: true, why: byTurns ? `Passed. At most ${m.max} counted.` : `Passed. Up to ${nb(markTime(m.max))} counted.` };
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
