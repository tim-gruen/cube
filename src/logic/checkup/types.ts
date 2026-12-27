/**
 * The check-up: a guided test that takes apart what a solve mixes up. What
 * the hands can do is measured with nothing left to find (a cross planned
 * without a clock, an F2L known by heart); what they take in solves comes from
 * the solves. The difference is seeing (docs/coach/08-check-up.md).
 *
 * Pure types: all of it is stored (services/checkup).
 */

import type { Level } from "../insights/levels";
import type { PracticeRef } from "../practice/howTo";

/** One attempt. Times are the cube's own clock, first turn to last. */
export type Trial =
  /** `stopMs`: the longest gap inside; a long one: the plan was lost and the eyes opened. `gaveUp`: not finished; `ms` up to there. */
  | { task: "cross"; at: number; ms: number; turns: number; stopMs: number; gaveUp?: boolean }
  /** `set`: which F2L; the same one is done REPS times in a row. */
  | { task: "f2l"; at: number; set: number; ms: number; turns: number }
  /** `case`: index into the run's cases. `again`: the same case a second time. `lookMs`: shown → first turn. */
  | { task: "ll"; at: number; case: number; again: boolean; ok: boolean; lookMs: number; ms: number };
export type TaskId = Trial["task"];

export interface LastLayerCase {
  kind: "oll" | "pll";
  name: string;
  /** encodeState of the whole cube. */
  state: string;
}
/** A check-up being done: kept after every attempt, so it can be left and gone on with. */
export interface Run {
  id: string;
  startedAt: number;
  /** The cross colour's face. */
  bottom: string;
  /** encodeState of each F2L. */
  f2l: string[];
  /** The short scramble to each, from any cube whose F2L is solved (as the cube names its faces). Absent: begun before there were any. */
  ways?: string[];
  /** Empty: the solves rule the last layer out as the limit (measure.lastLayerMatters). */
  ll: LastLayerCase[];
  trials: Trial[];
}

/** hands: turning, in every stage. plan: the cross and the start of the first pair. pairs: finding the others. last: seeing OLL, PLL and the top turns. */
export const SKILLS = ["hands", "plan", "pairs", "last"] as const;
export type Skill = (typeof SKILLS)[number];

/** Seconds of an average solve that go into it. */
export interface Estimate {
  ms: number;
  /** Standard error: how far chance may have moved it. */
  se: number;
  /** What the goal leaves for it. */
  goalMs: number;
}
/** "eyes": seeing in all, but none of the three alone. null: not clear yet. "none": at the goal. */
export type Limit = Skill | "eyes" | "none" | null;

export interface Checkup {
  id: string;
  /** When it was finished (epoch ms). */
  at: number;
  level: Level;
  /** Solves it was compared with, and when the oldest of them was (missing: not known). */
  solves: number;
  from?: number;
  skills: Record<Skill, Estimate>;
  limit: Limit;
  /** What to practise; null: today's plan as it is. */
  how: PracticeRef | null;
  /** The numbers behind the sentence, ms. `known`: with nothing to find; null: too few attempts to say. */
  facts: {
    cross: { knownMs: number | null; inSolvesMs: number; clean: number; of: number };
    /**
     * `inSolvesMs`: from the first pair's first turn on, as in the test. `turns`: of the attempts behind `knownMs`.
     * `handsMs`: what the hands would need for the goal's number of turns. `learningMs`: how much faster the last
     * two times were than the two before.
     */
    f2l: { knownMs: number; inSolvesMs: number; turns: number; inSolvesTurns: number; handsMs: number; learningMs: number };
    /** `lookMs`: a case on the screen, beyond what the same case takes when known; null: too few. */
    last: { turnMs: number; seeMs: number; lookMs: number | null };
  };
  /** The attempts it is made of, and the cases (so that the next one gets others). */
  trials: Trial[];
  cases: string[];
}
