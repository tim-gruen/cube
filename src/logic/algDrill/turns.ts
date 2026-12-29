/**
 * Where in an algorithm a try went wrong or stood still.
 *
 * Read from the turns while they are at hand; what is kept with the try is a few
 * numbers (AlgorithmAttempt.turns), since tries live in localStorage by the
 * thousand; the time of every turn only with the newest (withoutOldGaps). A place is the index of a written move.
 *
 * Pure.
 */

import "../sameSideTwice";
import { SequenceTracker, parseAlg, solvedState } from "@wodzik/cubecore/core";
import type { Orientation } from "../../types/cube";
import type { AlgSlip } from "../insights/types";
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
  /** Of a try without a wrong turn: ms from the turn before to each written move, 0 where there was none (the first, a rotation). */
  gaps?: number[];
  /** Of a solve: which turns were made at the slip, and which are right. Not kept with a try. */
  wrong?: Pick<AlgSlip, "right" | "made" | "leftOut" | "back">;
}

/** So many tries keep the time of every turn: older ones say how it was, and cost room. */
const KEEP_GAPS = 20;
/** Tries with a new one at the end: the time of every turn goes from all but the newest. The same list when there is nothing to take away. */
export function withoutOldGaps<A extends { turns?: TurnTrace }>(tries: readonly A[]): A[] {
  let left = KEEP_GAPS;
  const out = [...tries];
  for (let i = out.length - 1; i >= 0; i--) {
    const t = out[i].turns;
    if (!t?.gaps || left-- > 0) continue;
    const { gaps: _, ...rest } = t;
    out[i] = { ...out[i], turns: rest };
  }
  return out;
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
  if (trace.slip === undefined && tracker.progress.done === tracker.steps.length) {
    // a half turn done as two quarters, a slice as two faces: one written move, its longest wait
    trace.gaps = Array.from({ length: of }, (_, i) => Math.round(Math.max(0, ...gaps.filter((g) => g.token === i).map((g) => g.ms))));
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
