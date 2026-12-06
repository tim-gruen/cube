/**
 * "Compare this step" (user feedback after 08: "I still can't inspect and
 * compare what the optimal / alg solution would have been — same for the
 * cross"): for the cross or an F2L pair, the alternatives to what the user
 * turned, from the exact state the step started in.
 *
 * - Optimal: up to COMPARE_LIMIT optimal solutions of the step's stage — the
 *   cross trainer's stage for the cross, the single-pair stage of
 *   pairEfficiency.ts (pairStage: the cross and the pairs already in kept)
 *   for a pair. Solved on the PHYSICAL state with `frame` (the solver
 *   reframes); solutions come back as physical moves.
 * - Algorithm (a pair only): the recognised case's standard algorithm with
 *   its pre-AUF (pairJobs' `stdAlg`, held letters); none when a piece was
 *   stuck in another slot / no case was recognised.
 *
 * Every alternative carries both spellings: `held` (cross on D, the letters
 * every text shows) and `physical` (what the replay's <cube-player> turns —
 * it plays the physical recording). `reachesGoal` checks one on the physical
 * state through `view`.
 *
 * Split like pairEfficiency.ts: `compareJob` (sync, ~1 ms) → solutions (the
 * app's solver worker, services/stepCompareSolver.ts; here `solveCompareJob`
 * for tests) → `finishCompare`.
 *
 * Pure apart from the solvers' shared tables.
 */

import { type Frame, type Move, type State, applyMoves, checks, formatMove, parseAlg, view } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS, type F2LSlot } from "@wodzik/cubecore/cfop";
import { type StageDef, stageSolver } from "@wodzik/cubecore/solve";
import type { SolveRecord } from "../../types/solve";
import type { StageBoundary } from "../stageDetection/types";
import { crossCaseOf } from "../solveCases";
import type { SolveFacts } from "./types";
import { crossDownFrame, heldLetter, physicalAlg } from "./held";
import { pairJobs } from "./pairEfficiency";

/** Optimal solutions asked for (the user cycles through them). */
export const COMPARE_LIMIT = 3;

export type CompareKind = "cross" | "pair";

/** A step to compare: everything but its optimal solutions. Plain data (structured-clone safe). */
export interface CompareJob {
  unit: string;
  kind: CompareKind;
  /** The PHYSICAL state at the step's start. */
  state: State;
  /** frameForBottom(crossFace). */
  frame: Frame;
  stage: StageDef;
  /** A pair: its held slot, and the pairs already in (kept by every alternative). */
  slot: F2LSlot | null;
  done: F2LSlot[];
  /** The case's standard algorithm (pre-AUF merged), held letters; null: none. */
  stdAlg: string | null;
}

export interface Alternative {
  /** Held letters (cross on D). */
  held: string;
  /** Physical letters, for the player. */
  physical: string;
  moves: number;
  /** The friendliest of several optimal solutions (fingerScore). */
  friendly: boolean;
}

export interface StepCompare {
  /** Up to COMPARE_LIMIT, the most finger-friendly first. */
  optimal: Alternative[];
  /** A pair's standard algorithm; null for the cross or no recognised case. */
  alg: Alternative | null;
}

/**
 * How awkward a held sequence is to finger, roughly: R and U are free, L
 * and F a little, B and D (regrips, or a turn from below) the most. Lower
 * is friendlier. Deliberately simple.
 */
const FACE_COST: Record<string, number> = { R: 0, U: 0, L: 1, F: 1, B: 3, D: 3 };
export function fingerScore(held: string): number {
  return held
    .split(/\s+/)
    .filter(Boolean)
    .reduce((s, m) => s + (FACE_COST[m[0]] ?? 2), 0);
}

/** One held sequence as an alternative. */
export function alternativeOf(frame: Frame, held: string): Alternative {
  const tokens = held.split(/\s+/).filter(Boolean);
  return { held: tokens.join(" "), physical: physicalAlg(frame, held), moves: tokens.length, friendly: false };
}

/**
 * The step to compare (`unit`: "cross" or "f2l-1"…), or null: not CFOP, no
 * cross face, a step without moves of its own, a pair whose slot can't be
 * told. `boundaries`: the solve's own CFOP boundaries (healed ones if any).
 */
export function compareJob(
  rec: Pick<SolveRecord, "scramble" | "moves" | "method" | "cfop">,
  facts: SolveFacts,
  boundaries: readonly StageBoundary[],
  unit: string
): CompareJob | null {
  if (rec.method !== "CFOP") return null;
  const u = facts.units.find((x) => x.id === unit);
  if (!u || u.startMove === null || u.endMove === null || u.moves === 0) return null;
  if (unit === "cross") {
    const c = crossCaseOf(rec as SolveRecord, boundaries);
    if (!c) return null;
    return { unit, kind: "cross", state: c.start, frame: crossDownFrame(c.face), stage: CFOP_TRAINERS.cross(), slot: null, done: [], stdAlg: null };
  }
  const j = pairJobs(rec, facts, boundaries).find((x) => x.unit === unit);
  if (!j) return null;
  return { unit, kind: "pair", state: j.state, frame: j.frame, stage: j.stage, slot: j.slot, done: j.done, stdAlg: j.stdAlg };
}

/** Does this sequence of PHYSICAL moves, from the step's start, reach its goal (the cross; the cross, the pairs already in and the slot)? */
export function reachesGoal(job: Pick<CompareJob, "kind" | "state" | "frame" | "slot" | "done">, physical: string | readonly Move[]): boolean {
  let end: State;
  try {
    end = applyMoves(job.state, typeof physical === "string" ? parseAlg(physical) : physical);
  } catch {
    return false;
  }
  const v = view(end, job.frame);
  if (!checks.crossSolved(v)) return false;
  if (job.kind === "cross") return true;
  const pairs = new Set(checks.solvedPairs(v));
  return !!job.slot && pairs.has(job.slot) && job.done.every((s) => pairs.has(s));
}

/** A job and its optimal solutions (physical moves, as the solver returns them) → the alternatives. Solutions that miss the goal are dropped. */
export function finishCompare(job: CompareJob, solutions: readonly (readonly Move[])[]): StepCompare {
  const optimal = solutions
    .filter((s) => reachesGoal(job, s))
    .slice(0, COMPARE_LIMIT)
    .map((s) => alternativeOf(job.frame, s.map((m) => heldLetter(job.frame, formatMove(m))).join(" ")));
  // the friendliest first (stable: the solver's order breaks ties); marked only when it is a real choice
  const scored = optimal.map((a, i) => ({ a, i, s: fingerScore(a.held) })).sort((x, y) => x.s - y.s || x.i - y.i);
  const sorted = scored.map((x) => x.a);
  if (scored.length > 1 && scored[0].s < scored[scored.length - 1].s) sorted[0] = { ...sorted[0], friendly: true };
  const alg = job.stdAlg ? alternativeOf(job.frame, job.stdAlg) : null;
  return { optimal: sorted, alg: alg && reachesGoal(job, alg.physical) ? alg : null };
}

/** Optimal solutions of a job on this thread (tests; the app uses the worker). */
export function solveCompareJob(job: Pick<CompareJob, "stage" | "state" | "frame">): Move[][] {
  return stageSolver(job.stage).solve(job.state, { frame: job.frame, all: true, limit: COMPARE_LIMIT });
}
