/**
 * The user's own way and a better one, side by side: both lettered for the
 * same hold, turn under turn, and how many turns they go together. Compared by
 * where the pieces are, not by letters (two independent turns in the other
 * order are still the same way); where that can't be read, by letters.
 *
 * Pure.
 */

import { type Frame, type Move, type State, FRAMES, applyMoves, decodeState, parseAlg, reframe, transformMoves } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { crossKey, readCross } from "../crossCoach/crossModel";
import { heldAlg } from "../frameView";
import { collapseIdenticalMoves, oneFaceAtATime } from "../moveReduction";

/** Turns from a case, as held and as the cube itself names them. */
export interface Turns {
  tokens: string[];
  moves: Move[];
}
export interface WaysBeside {
  /** The case, as the cube has it, and the hold both are lettered for. */
  state: State;
  frame: Frame;
  yours: Turns;
  better: Turns;
  /** So many turns the two go together. */
  shared: number;
}

const plain = (t: string | undefined) => t?.replace("2'", "2");

/** `way`: lettered for its own hold where it has one. `onlyCross`: that is what both are for. Null: the case can't be read. */
export function waysBeside(a: Pick<TrainerAttempt, "caseState" | "frameId" | "moves">, way: { tokens: readonly string[]; frame?: Frame }, onlyCross: boolean): WaysBeside | null {
  const state = a.caseState ? decodeState(a.caseState) : null;
  const frame = way.frame ?? FRAMES.find((f) => f.id === a.frameId);
  if (!state || !frame) return null;
  const own = parseAlg(collapseIdenticalMoves(oneFaceAtATime(a.moves.map((m) => m.move))).join(" "));
  const yours: Turns = { tokens: own.map((m) => heldAlg([m], frame)), moves: own };
  const better = turnsOf(way.tokens, frame);
  const most = Math.min(own.length, better.moves.length);
  let shared = 0;
  if (onlyCross && readCross(reframe(state, frame))) {
    const at = (moves: readonly Move[]) => crossKey(readCross(reframe(applyMoves(state, moves), frame))!);
    for (let n = most; n > 0 && !shared; n--) if (at(own.slice(0, n)) === at(better.moves.slice(0, n))) shared = n;
  } else while (shared < most && plain(yours.tokens[shared]) === plain(better.tokens[shared])) shared++;
  return { state, frame, yours, better, shared };
}

export function turnsOf(tokens: readonly string[], frame: Frame): Turns {
  return { tokens: [...tokens], moves: tokens.flatMap((t) => transformMoves(parseAlg(t), frame)) };
}
