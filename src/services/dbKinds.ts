/**
 * How a solve and a trainer attempt are stored (services/dbRecords).
 *
 * Both carry fields that are cheap functions of the others; storing them
 * doubled their size. They are dropped when stored and made again on read, so
 * the rest of the app sees full records:
 * - every move's `phase` is "active" (a record holds only the timed part);
 * - a move's `timestamp` is the start plus its `relativeMs`: a solve has the
 *   start (`timerStartedAt`), an attempt gets it as `movesT0`;
 * - a solve's `reducedMoves` / `scrambleMoves` come from its moves / scramble.
 *
 * An attempt whose moves don't fit that (never seen) keeps them as they are.
 * Older builds read attempts as they lie in the old key or a backup, so there
 * the moves are full (`portable`); solves they always read in the compact form.
 */

import type { MoveRecord } from "../types/session";
import type { SolveRecord } from "../types/solve";
import type { TrainerAttempt } from "../types/trainer";
import { collapseIdenticalMoves } from "../logic/moveReduction";
import { isAttemptRecord, isSolveRecord } from "../logic/backupMerge";
import type { Raw, RecordKind } from "./dbRecords";

type StoredMove = Pick<MoveRecord, "move" | "relativeMs">;
const compactMoves = (moves: readonly StoredMove[]): StoredMove[] => moves.map(({ move, relativeMs }) => ({ move, relativeMs }));
const fullMoves = (moves: readonly StoredMove[], t0: number): MoveRecord[] =>
  moves.map(({ move, relativeMs }) => ({ move, relativeMs, timestamp: t0 + relativeMs, phase: "active" }));

/** Fields of a solve (all of them, or an edit's) without what is worked out on read. */
export function encodeSolve(record: Raw): Raw {
  const { reducedMoves: _reducedMoves, scrambleMoves: _scrambleMoves, ...rest } = record;
  return Array.isArray(rest.moves) ? { ...rest, moves: compactMoves(rest.moves as StoredMove[]) } : rest;
}

export const SOLVE_KIND: RecordKind<SolveRecord> = {
  name: "solves",
  legacyKey: "nact_solves",
  valid: isSolveRecord,
  encode: encodeSolve,
  portable: (stored) => stored,
  decode(raw) {
    const stored = raw as unknown as Omit<SolveRecord, "moves"> & { moves: StoredMove[] };
    const moves = fullMoves(stored.moves, stored.timerStartedAt);
    return {
      ...stored,
      moves,
      reducedMoves: collapseIdenticalMoves(moves.map((m) => m.move)),
      scrambleMoves: stored.scramble.trim().split(/\s+/).filter(Boolean),
    };
  },
};

/** The page clock at the attempt's start, if its moves are exactly start + relativeMs, all in the active phase, and nothing else. */
function movesStart(moves: readonly Partial<MoveRecord>[]): number | null {
  const t0 = (moves[0]?.timestamp ?? NaN) - (moves[0]?.relativeMs ?? NaN);
  const fits = moves.every((m) => m.phase === "active" && Object.keys(m).length === 4 && Math.abs(m.timestamp! - m.relativeMs! - t0) < 0.01);
  return fits && Number.isFinite(t0) ? t0 : null;
}

export const ATTEMPT_KIND: RecordKind<TrainerAttempt> = {
  name: "attempts",
  legacyKey: "nact_trainer_attempts",
  valid: isAttemptRecord,
  encode(record) {
    if (record.movesT0 !== undefined) return record;
    const moves = record.moves as MoveRecord[];
    const movesT0 = movesStart(moves);
    return movesT0 === null ? record : { ...record, moves: compactMoves(moves), movesT0 };
  },
  decode(stored) {
    return ATTEMPT_KIND.portable(stored) as unknown as TrainerAttempt;
  },
  portable(stored) {
    const { movesT0, ...rest } = stored;
    return typeof movesT0 === "number" ? { ...rest, moves: fullMoves(rest.moves as StoredMove[], movesT0) } : rest;
  },
};
