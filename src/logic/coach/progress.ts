/**
 * How far a practice block is, read from what the app saves anyway: solves,
 * trainer attempts, algorithm drills since the block was started. Nothing is
 * counted twice and nothing has to be ticked off. Only the first `target`
 * tries count, so more practice never makes a passed block fail.
 *
 * Pure.
 */

import type { TrainerAttempt } from "../../types/trainer";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import type { CoachRow, StoredBlock } from "./types";

/** What the plan trainer adds to an attempt (all optional, contract T → C). */
export type CoachAttempt = Pick<TrainerAttempt, "endedAt" | "type" | "face" | "slots" | "targetLength" | "timeMs" | "moveCount" | "isDNF"> &
  Partial<Pick<TrainerAttempt, "moves" | "hintUsed" | "virtual" | "recognitionMs" | "retry">> & { trainMode?: "free" | "plan"; passed?: boolean; longestPauseMs?: number };

/** One algorithm drill try: ms, and whether it went wrong. */
export interface DrillTry {
  ms: number;
  wrong: boolean;
}

export interface Evidence {
  attempts: readonly CoachAttempt[];
  /** Timed CFOP solves with when they ended; `row` null: not read yet. Any order. */
  solves: readonly { at: number; row: CoachRow | null }[];
  /** Tries of the block's drill case since it was started, oldest first. */
  drill?: (block: StoredBlock) => DrillTry[];
}

const gaps = (a: CoachAttempt) => (a.moves ?? []).slice(1).map((m, i) => m.relativeMs - a.moves![i].relativeMs);
/** The longest stop between two turns. */
export const longestPause = (a: CoachAttempt) => a.longestPauseMs ?? Math.max(0, ...gaps(a));
/** All waiting in it: what the gaps are over the time a turn takes. */
export const waited = (a: CoachAttempt) => gaps(a).reduce((s, g) => s + Math.max(0, g - TURN_ALLOWANCE_MS), 0);

/** Every try of the block so far, oldest first: passed or not. */
export function triesOf(block: StoredBlock, ev: Evidence): boolean[] {
  if (block.startedAt === null) return [];
  const since = block.startedAt;
  const spec = block.spec;
  if (spec.type === "drill") return (ev.drill?.(block) ?? []).map((t) => !t.wrong && t.ms <= spec.maxMs);
  if (spec.type === "solves") {
    return ev.solves
      .filter((s) => s.at >= since)
      .sort((a, b) => a.at - b.at)
      .map(({ row }) => {
        if (spec.mark === "any") return true;
        if (!row) return false;
        if (spec.mark === "time") return row.ms <= spec.maxMs;
        if (spec.mark === "clean") return row.parts.mistakes === 0;
        return !!row.pairs[0] && row.pairs[0].look <= spec.maxMs;
      });
  }
  const set = (xs: readonly string[] | undefined) => [...(xs ?? [])].sort().join();
  const mine = (a: CoachAttempt): boolean => {
    // the same case once more is known already: practice, but no try
    if (a.endedAt < since || a.face !== spec.bottom || a.retry) return false;
    if (spec.type === "cross") return a.type === "cross" && a.targetLength === spec.level;
    if (spec.type === "recog") return a.type === spec.kind && !!a.virtual;
    if (a.type !== "f2l") return false;
    return set(a.slots) === (spec.type === "lookahead" ? "BL,BR,FL,FR" : set(spec.slots));
  };
  const good = (a: CoachAttempt): boolean => {
    if (a.isDNF || a.hintUsed) return false;
    // not by the attempt's own `passed`: outside the block that goes by the trainer's pass mark, not by what the block says it asks for
    if (spec.type === "cross") return longestPause(a) <= spec.maxPauseMs && a.moveCount <= spec.maxMoves;
    if (spec.type === "recog") return a.recognitionMs !== undefined && a.recognitionMs <= spec.maxMs;
    if (spec.type === "lookahead") return waited(a) <= spec.maxMs;
    return spec.mark === "time" ? a.timeMs <= spec.max : a.moveCount <= spec.max;
  };
  return ev.attempts
    .filter(mine)
    .sort((a, b) => a.endedAt - b.endedAt)
    .map(good);
}

/**
 * Each solve goes to one block only: of those open when it was done, the one
 * started last. Finished blocks take part, so that theirs don't count again.
 */
export function shareSolves<S extends { at: number }>(blocks: readonly StoredBlock[], solves: readonly S[]): Map<string, S[]> {
  const mine = blocks.filter((b) => b.spec.type === "solves" && b.startedAt !== null).sort((a, b) => b.startedAt! - a.startedAt!);
  const out = new Map(mine.map((b) => [b.id, [] as S[]]));
  for (const s of [...solves].sort((a, b) => a.at - b.at)) {
    const b = mine.find((x) => x.startedAt! <= s.at && out.get(x.id)!.length < x.target);
    if (b) out.get(b.id)!.push(s);
  }
  return out;
}

export interface Count {
  done: number;
  passed: number;
}
export function countBlock(block: StoredBlock, ev: Evidence): Count {
  const tries = triesOf(block, ev).slice(0, block.target);
  return { done: tries.length, passed: tries.filter(Boolean).length };
}

export const isDone = (b: Pick<StoredBlock, "done" | "target">) => b.done >= b.target;
export const isPassed = (b: Pick<StoredBlock, "passed" | "need">) => b.passed >= b.need;
