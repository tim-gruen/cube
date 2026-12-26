/**
 * Where in an algorithm a try went wrong or stood still.
 *
 * Read from the turns while they are at hand; what is kept with the try is two
 * numbers (AlgorithmAttempt.turns), since tries live in localStorage by the
 * thousand. A place is the index of a written move.
 *
 * Pure.
 */

import { SequenceTracker, parseAlg, solvedState } from "@wodzik/cubecore/core";
import type { Orientation } from "../../types/cube";
import { orientationToFrame } from "../cubecoreSequence";
import { parseMove } from "../moveParser";

/** Where one try left the algorithm, and where it stood still. Neither: it ran through. */
export interface TurnTrace {
  /** Written moves the algorithm had: it may be edited later, and the places then say nothing. */
  of: number;
  /** The move that was due when the first wrong turn came. */
  slip?: number;
  /** The move that was waited for. */
  stall?: number;
}

/** A gap is a stop from this long on, and from this many times the usual gap of the same try. */
const STALL_MS = 300;
const STALL_TIMES = 2.5;

export interface TimedMove {
  move: string;
  /** Any clock, ms. */
  at: number;
}

/** The written moves, without the brackets some are grouped with. */
export const tokensOf = (alg: string): string[] => alg.replace(/[()[\]]/g, " ").trim().split(/\s+/).filter(Boolean);

/** `moves`: lettered as held. Null: nothing to read. */
export function readTurns(alg: string, moves: readonly TimedMove[], orientation?: Orientation): TurnTrace | null {
  const of = tokensOf(alg).length;
  if (!moves.length || !of) return null;
  const tracker = new SequenceTracker(alg, solvedState(), { frame: orientationToFrame(orientation) });
  const trace: TurnTrace = { of };
  const gaps: { token: number; ms: number }[] = [];
  for (const [i, m] of moves.entries()) {
    const before = tracker.progress;
    const due = tracker.steps[before.done]?.token;
    if (due === undefined) break;
    let undo = 0;
    for (const t of parseAlg(m.move)) undo = tracker.push(t).undo.length;
    if (i > 0) gaps.push({ token: due, ms: m.at - moves[i - 1].at });
    if (undo) {
      trace.slip = due;
      break; // what follows is putting it right
    }
  }
  // the pause before a wrong turn belongs to the wrong turn
  if (trace.slip !== undefined) gaps.pop();
  if (gaps.length >= 4) {
    const usual = gaps.map((g) => g.ms).sort((a, b) => a - b)[gaps.length >> 1];
    const longest = gaps.reduce((a, b) => (b.ms > a.ms ? b : a));
    if (longest.ms >= Math.max(STALL_MS, usual * STALL_TIMES)) trace.stall = longest.token;
  }
  return trace;
}

export const isRotation = (token: string): boolean => parseMove(token)?.isRotation ?? false;

/** Written moves `from` … `to` (inclusive) of an algorithm. */
export interface Part {
  from: number;
  to: number;
}

/** The turn with the two before and the two after it; rotations on the way are taken along but not counted. */
export function partAround(tokens: readonly string[], at: number): Part {
  const walk = (step: 1 | -1) => {
    let i = at;
    let last = at;
    for (let left = 2; left > 0; ) {
      i += step;
      if (i < 0 || i >= tokens.length) break;
      if (isRotation(tokens[i])) continue;
      last = i;
      left--;
    }
    return last;
  };
  return { from: walk(-1), to: walk(1) };
}

/** Is the part less than the algorithm? With five or six turns there is nothing to take out. */
export const isRealPart = (tokens: readonly string[], p: Part): boolean => tokens.filter((t) => !isRotation(t)).length > tokens.slice(p.from, p.to + 1).filter((t) => !isRotation(t)).length + 1;

/** The turn as one counts it on the page: rotations are not turns. */
export const turnNumber = (tokens: readonly string[], at: number): number => tokens.slice(0, at + 1).filter((t) => !isRotation(t)).length;

/** The part alone, and the algorithm from there on: undone from a solved cube, it gives the cube the part starts from. */
export const partText = (tokens: readonly string[], p: Part): { alg: string; toTheEnd: string } => ({ alg: tokens.slice(p.from, p.to + 1).join(" "), toTheEnd: tokens.slice(p.from).join(" ") });
