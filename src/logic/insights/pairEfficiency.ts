/**
 * F2L pair move efficiency (user feedback 5): for each pair, the moves the
 * user turned against the fewest possible for that slot from the exact
 * state the pair started in, and against the standard algorithm of the case
 * it was in (+1 for its pre-AUF).
 *
 * Per F2L unit with moves of its own (facts' raw startMove / endMove):
 * - the state before its first move is the pair's start; the slot is the
 *   one solved by the end of the unit that was not solved at its start;
 * - optimal: a single-pair solver, `stageSolver(f2lStage([...solvedBefore,
 *   slot]))`, on the PHYSICAL state with `frame = frameForBottom(crossFace)`
 *   (the solver reframes; never a view()ed state — distances would never
 *   reach 0). No xcross tables, planPairs or multi-pair distances;
 * - the case: `recognizeF2L(view(state, frame), slot)` (null when a piece is
 *   stuck in another slot);
 * - letters as held (cross on D, last layer on U): `heldLetter(frame, …)`;
 * - movesUsed = the unit's collapsed count (UnitFacts.moves, the scorecard's).
 *
 * The work is split so the same code runs here (sync: tests) and through the
 * app's solver worker (services/pairEfficiencySolver.ts): `pairJobs` (replay
 * and recognition, ~1 ms) → an optimal solution per job → `finishPair`.
 *
 * Pure apart from the solvers' shared tables.
 */

import { type Frame, type Move, type State, applyMove, applyMoves, checks, formatAlg, formatMove, parseAlg, simplify, solvedState, toFaceTurns, view } from "@wodzik/cubecore/core";
import { type F2LSlot, recognizeF2L } from "@wodzik/cubecore/cfop";
import { f2lStage } from "@wodzik/cubecore/analyze";
import { type StageDef, stageSolver } from "@wodzik/cubecore/solve";
import type { SolveRecord } from "../../types/solve";
import type { StageBoundary } from "../stageDetection/types";
import type { SolveFacts } from "./types";
import { crossDownFrame, crossFaceOf, heldLetter } from "./held";

export interface PairEfficiency {
  unit: "f2l-1" | "f2l-2" | "f2l-3" | "f2l-4";
  /** Held slot FR / FL / BR / BL (cross on D). */
  slot: string;
  /** Recognised F2L case at the pair's start ("F2L 34"); null if none / a piece stuck in another slot. */
  caseId: string | null;
  /** Collapsed moves of the unit (UnitFacts.moves). */
  movesUsed: number;
  optimal: number;
  /** Held letters. */
  optimalAlg: string;
  /** The standard algorithm's moves, +1 when it needs a pre-AUF (merged into a leading U). */
  stdAlgMoves: number | null;
  /** Pre-AUF + algorithm as face turns, held letters (rotations resolved: "y R' U2 R" → "B' U2 B"). */
  stdAlg: string | null;
  /** movesUsed − (stdAlgMoves ?? optimal) */
  excess: number;
  /** ≥ 4 over the std alg, or ≥ 5 over optimal when there is no std alg. */
  flag: boolean;
}

/** Over the standard algorithm by this many moves: flagged. */
export const PAIR_OVER_ALG = 4;
/** Over optimal by this many moves (no standard algorithm): flagged. */
export const PAIR_OVER_OPTIMAL = 5;

const F2L_UNITS = ["f2l-1", "f2l-2", "f2l-3", "f2l-4"] as const;
const SLOTS: readonly F2LSlot[] = ["FR", "FL", "BL", "BR"];

/** One pair to solve: everything but its optimal solution. Plain data (structured-clone safe). */
export interface PairJob {
  unit: PairEfficiency["unit"];
  slot: F2LSlot;
  /** Pairs solved at the pair's start (the optimal keeps them). */
  done: F2LSlot[];
  /** The PHYSICAL state at the pair's start. */
  state: State;
  /** frameForBottom(crossFace). */
  frame: Frame;
  stage: StageDef;
  caseId: string | null;
  stdAlg: string | null;
  stdAlgMoves: number | null;
  movesUsed: number;
}

const moveCache = new Map<string, Move | null>();
function moveOf(text: string): Move | null {
  let m = moveCache.get(text);
  if (m === undefined) {
    try {
      m = parseAlg(text)[0] ?? null;
    } catch {
      m = null;
    }
    moveCache.set(text, m);
  }
  return m;
}

/**
 * A case's pre-AUF + algorithm as the face turns a smart cube reports (held
 * letters, rotations and wide turns resolved, the pre-AUF merged into a
 * leading U), so its length counts like the user's own moves.
 */
export function stdAlgTurns(preAuf: string, alg: string): Move[] {
  return simplify(toFaceTurns(`${preAuf} ${alg}`.replace(/[()]/g, " ").trim()).moves);
}

/**
 * The single-pair stage: the cross, the pairs already in, and `slot` — the
 * pieces and goal of `f2lStage([...done, slot])`, with smaller tables: each
 * pair's corner + edge with two adjacent cross edges (4 pieces, 330 k
 * entries, ~0.1 s each) instead of the cross + one piece (5 pieces, 8 MB,
 * ~2.7 s each: ~22 s cold for the four slots, measured in Bun). The heuristic
 * is still a max of exact distances, so the length is still optimal; warm,
 * a pair takes under 1 ms.
 */
export function pairStage(done: readonly F2LSlot[], slot: F2LSlot): StageDef {
  return smallTables(f2lStage([...SLOTS.filter((s) => done.includes(s) && s !== slot), slot]));
}

/** f2lStage's def (cross = pieces 0–3, then each slot's edge, corner) with 4-piece groups. */
function smallTables(def: StageDef): StageDef {
  const groups: number[][] = [[0, 1, 2, 3]];
  for (let e = 4; e + 1 < def.pieces.length; e += 2) groups.push([e, e + 1, 0, 1], [e, e + 1, 2, 3]);
  return { ...def, name: `${def.name}/pair`, groups };
}

/** Every piece table the pair solvers use (cross + each slot piece), for a prewarm. */
export function pairSolverStages(): StageDef[] {
  return [pairStage(SLOTS.slice(1), SLOTS[0])];
}

/**
 * The pairs of a CFOP solve, in unit order. `boundaries` only name the
 * cross face (default: the record's CFOP boundaries).
 */
export function pairJobs(
  rec: Pick<SolveRecord, "scramble" | "moves" | "method" | "cfop">,
  facts: SolveFacts,
  boundaries: readonly StageBoundary[] = rec.cfop ?? []
): PairJob[] {
  if (rec.method !== "CFOP") return [];
  const crossFace = crossFaceOf(boundaries);
  if (!crossFace) return [];
  const frame = crossDownFrame(crossFace);
  const units = F2L_UNITS.map((id) => facts.units.find((u) => u.id === id)).filter(
    (u): u is NonNullable<typeof u> => !!u && u.startMove !== null && u.endMove !== null && u.endMove >= u.startMove
  );
  if (!units.length) return [];

  // The replay: physical states after i raw moves.
  let first: State;
  try {
    first = applyMoves(solvedState(), rec.scramble);
  } catch {
    return [];
  }
  const states: State[] = [first];
  const stateAt = (i: number): State | null => {
    while (states.length <= i && states.length <= rec.moves.length) {
      const m = moveOf(rec.moves[states.length - 1].move);
      const prev = states[states.length - 1];
      states.push(m ? applyMove(prev, m) : prev);
    }
    return states[i] ?? null;
  };

  const jobs: PairJob[] = [];
  const assigned = new Set<F2LSlot>();
  for (const u of units) {
    const start = stateAt(u.startMove!);
    const end = stateAt(u.endMove! + 1);
    if (!start || !end) continue;
    const before = view(start, frame);
    if (!checks.crossSolved(before)) continue;
    const had = new Set(checks.solvedPairs(before) as F2LSlot[]);
    const solvedNow = (checks.solvedPairs(view(end, frame)) as F2LSlot[]).filter((p) => !had.has(p) && !assigned.has(p));
    const named = u.case?.slot as F2LSlot | undefined;
    const slot = named && solvedNow.includes(named) ? named : solvedNow[0];
    if (!slot) continue;
    assigned.add(slot);
    const done = SLOTS.filter((p) => had.has(p));

    let caseId: string | null = null;
    let stdAlg: string | null = null;
    let stdAlgMoves: number | null = null;
    try {
      const m = recognizeF2L(before, slot);
      if (m && m !== "solved") {
        caseId = m.id;
        const pre = m.preAuf && m.preAuf !== "-" ? m.preAuf.trim() : "";
        const turns = stdAlgTurns(pre, m.alg);
        stdAlg = formatAlg(turns);
        stdAlgMoves = turns.length;
      }
    } catch {
      // not a recognisable F2L state: no case
    }
    jobs.push({ unit: u.id as PairEfficiency["unit"], slot, done, state: start, frame, stage: pairStage(done, slot), caseId, stdAlg, stdAlgMoves, movesUsed: u.moves });
  }
  return jobs;
}

/** A job and its optimal solution (physical moves, as the solver returns them) → the pair's efficiency; null without one. */
export function finishPair(job: PairJob, solution: readonly Move[] | null | undefined): PairEfficiency | null {
  if (!solution) return null;
  const optimal = solution.length;
  const optimalAlg = solution.map((m) => heldLetter(job.frame, formatMove(m))).join(" ");
  const excess = job.movesUsed - (job.stdAlgMoves ?? optimal);
  const flag = job.stdAlgMoves !== null ? job.movesUsed - job.stdAlgMoves >= PAIR_OVER_ALG : job.movesUsed - optimal >= PAIR_OVER_OPTIMAL;
  return { unit: job.unit, slot: job.slot, caseId: job.caseId, movesUsed: job.movesUsed, optimal, optimalAlg, stdAlgMoves: job.stdAlgMoves, stdAlg: job.stdAlg, excess, flag };
}

/** One optimal solution of a job, solved on this thread (the shared tables build on first use). */
export function solveJob(job: Pick<PairJob, "stage" | "state" | "frame">): Move[] | null {
  return stageSolver(job.stage).solve(job.state, { frame: job.frame })[0] ?? null;
}

/**
 * The efficiency of each F2L pair, in unit order, synchronously on this
 * thread (tests). The app goes through services/pairEfficiencySolver.ts
 * (the solver worker). `boundaries` name the cross face (default: the
 * record's own).
 */
export function computePairEfficiency(rec: SolveRecord, facts: SolveFacts, boundaries?: readonly StageBoundary[]): PairEfficiency[] {
  return pairJobs(rec, facts, boundaries)
    .map((j) => finishPair(j, solveJob(j)))
    .filter((p): p is PairEfficiency => p !== null);
}
