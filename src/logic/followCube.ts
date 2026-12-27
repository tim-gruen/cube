/**
 * Guiding a smart cube in the user's hands (components/player/FollowOnCube):
 * from wherever it is to a case, then through a solution one turn at a time.
 *
 * Two legs, each a sequence followed by cubecore's SequenceTracker (through
 * logic/cubecoreSequence — the engine every scramble and algorithm in the app
 * uses): it matches cube states, so a half turn arrives as two quarters
 * either way, turns on one axis count in any order, and a wrong turn comes
 * with its way back. This module only says which leg is on and what to show.
 *
 * Everything is lettered for the grip (`frame`); the cube's own turns are
 * physical faces. After a rotation in an algorithm the letters move with it.
 *
 * "Again" goes back to the case. The turns made since the cube was last at
 * the case are kept, so the way back is usually those undone (a handful of
 * turns) and not a new 18-move route — `knownWay`.
 *
 * PURE — the solver and the cube are the component's.
 */

import { type Frame, type Move, type State, type TurnArrow, applyMoves, formatMove, invert, parseAlg, simplify, statesEqual, turnArrow } from "@wodzik/cubecore/core";
import type { TokenStatus } from "@wodzik/cubecore/core";
import { followSequence } from "./cubecoreSequence";
import { heldAlg } from "./frameView";

export interface FollowCase {
  /** Physical cube state the solution starts from. */
  caseState: State;
  frame: Frame;
  /** The solution, as held in `frame`. */
  tokens: readonly string[];
}

export interface Leg {
  /** As held. */
  tokens: readonly string[];
  /** The cube when it began (physical). */
  start: State;
  /** Turns made in it, as the cube reported them. */
  turns: readonly string[];
}

/** planning: the way to the case is being worked out · setup: turning there · solution · done. */
export type FollowPhase = "planning" | "setup" | "solution" | "done";

export interface FollowState {
  phase: FollowPhase;
  /** The leg being turned (done: the solution, all of it); null while planning. */
  leg: Leg | null;
  /** Turns since the cube was at the case (null: it hasn't been, as far as we know). */
  sinceCase: readonly string[] | null;
}

/** A slip this long on the way to the case: a new way from here is easier than undoing it. */
const REPLAN_AFTER = 4;
/** The way back by undoing is taken up to this many turns; the solver finds anything in about 20. */
const KNOWN_WAY_MAX = 14;

/** `sinceCase`: turns the host knows were made since the case (an attempt just finished); wrong guesses do no harm (knownWay checks). */
export const followStart = (sinceCase: readonly string[] | null = null): FollowState => ({ phase: "planning", leg: null, sinceCase });

/** The way from the cube to the case by undoing what was done since — if that really is where the cube is, and it's short. */
export function knownWay(c: FollowCase, cube: State, sinceCase: readonly string[] | null): Move[] | null {
  if (statesEqual(cube, c.caseState)) return [];
  if (!sinceCase?.length) return null;
  const turns = parseAlg(sinceCase.join(" "));
  if (!statesEqual(applyMoves(c.caseState, turns), cube)) return null;
  const way = invert(simplify(turns));
  return way.length <= KNOWN_WAY_MAX ? way : null;
}

function atCase(c: FollowCase): FollowState {
  const leg: Leg = { tokens: c.tokens, start: c.caseState, turns: [] };
  return { phase: legComplete(leg, c.frame) ? "done" : "solution", leg, sinceCase: [] };
}

const legComplete = (leg: Leg, frame: Frame) => followSequence(leg.tokens.join(" "), { start: leg.start, frame }, leg.turns)?.progress.complete ?? true;

/** The way (physical moves) from `cube` to the case is known: turn it — or start the solution, when already there. */
export function followPlanned(s: FollowState, c: FollowCase, cube: State, way: readonly Move[]): FollowState {
  if (s.phase !== "planning") return s;
  if (!way.length) return atCase(c);
  return { ...s, phase: "setup", leg: { tokens: way.map((m) => heldAlg([m], c.frame)), start: cube, turns: [] } };
}

/** A turn of the cube. */
export function followTurn(s: FollowState, c: FollowCase, turn: string): FollowState {
  const sinceCase = s.sinceCase && [...s.sinceCase, turn];
  // Planning: the component sees the cube has moved on and plans again. Done: turning it in the hands is free.
  if (!s.leg || s.phase === "planning" || s.phase === "done") return { ...s, sinceCase };
  const leg: Leg = { ...s.leg, turns: [...s.leg.turns, turn] };
  const p = followSequence(leg.tokens.join(" "), { start: leg.start, frame: c.frame }, leg.turns)!.progress;
  if (s.phase === "setup") {
    if (p.complete) return atCase(c);
    if (p.undo.length >= REPLAN_AFTER) return { phase: "planning", leg: null, sinceCase };
    return { ...s, leg, sinceCase };
  }
  return { phase: p.complete ? "done" : "solution", leg, sinceCase };
}

/** Back to the case from wherever the cube is — "Again", or the cube's state changed other than by a turn (`lost`). */
export const followAgain = (s: FollowState, lost = false): FollowState => ({ phase: "planning", leg: null, sinceCase: lost ? null : s.sinceCase });

/** What to turn now, and where the leg stands. */
export interface FollowView {
  tokens: readonly string[];
  status: TokenStatus[];
  /** Written moves done (display). */
  done: number;
  /**
   * next: the move due · finish: half of it is in, the same again ·
   * undo: a wrong turn, take it back.
   */
  kind: "next" | "finish" | "undo" | null;
  /** That turn, as held ("U'"). */
  turn: string | null;
  /** The written move due (undo: the one to go on with afterwards). */
  token: number | null;
  /** Undo: all turns to take back, first first; and what was turned last. */
  undo: string[];
  wrong: string | null;
  /** On the cube's own axes, for the drawn cube. */
  arrows: TurnArrow[];
  /** How the cube is held now (a rotation in the algorithm changes it). */
  frame: Frame;
}

/** The quarter turn of a face an arrow stands for. */
const QUARTERS: readonly Move[] = parseAlg("U U' D D' R R' L L' F F' B B'");
const quarterOf = (arrow: TurnArrow): Move =>
  QUARTERS.find((m) => {
    const a = turnArrow(m);
    return a.axis === arrow.axis && a.quarters === arrow.quarters && a.layers[0] === arrow.layers[0];
  })!;

/**
 * One's own turns can have R' L2 R in them. The tracker takes what is on one
 * axis together, there only L2, and does not know the cube halfway through it:
 * the first quarter would be a wrong turn, each time it is tried again.
 */
function halfBegun(leg: Leg, frame: Frame, back: Move): Pick<FollowView, "kind" | "turn" | "token" | "arrows" | "frame"> | null {
  const before = followSequence(leg.tokens.join(" "), { start: leg.start, frame }, leg.turns.slice(0, -1));
  if (!before || before.progress.undo.length || before.next?.kind === "finish" || before.dueToken === null) return null;
  const due = heldAlg([back], before.dueFrame)[0];
  const written = formatMove(before.written[before.dueToken]);
  if (written !== `${due}2`) return null;
  const again = invert([back])[0];
  return { kind: "finish", turn: heldAlg([again], before.dueFrame), token: before.dueToken, arrows: [turnArrow(again)], frame: before.dueFrame };
}

export function followView(leg: Leg, frame: Frame): FollowView {
  const f = followSequence(leg.tokens.join(" "), { start: leg.start, frame }, leg.turns);
  if (!f) return { tokens: leg.tokens, status: [], done: 0, kind: null, turn: null, token: null, undo: [], wrong: null, arrows: [], frame };
  const { progress: p, next, dueToken, dueFrame } = f;
  const base = { tokens: leg.tokens, status: p.tokens, done: p.tokens.filter((t) => t === "done").length, token: dueToken, undo: [] as string[], wrong: null, frame: dueFrame };
  const half = p.undo.length === 1 ? halfBegun(leg, frame, p.undo[0]) : null;
  if (half) return { ...base, ...half };
  if (p.undo.length) {
    // The turn back, even where the tracker would offer back-and-on in one go (U for U': "U2"): one thing at a time.
    const last = leg.turns[leg.turns.length - 1];
    return {
      ...base,
      kind: "undo",
      turn: heldAlg([p.undo[0]], dueFrame),
      undo: p.undo.map((m) => heldAlg([m], dueFrame)),
      wrong: last ? heldAlg(parseAlg(last), dueFrame) : null,
      arrows: [turnArrow(p.undo[0])],
    };
  }
  if (!next || dueToken === null) return { ...base, kind: null, turn: null, arrows: [] };
  if (next.kind === "finish") {
    // The rest of a half turn: the quarter again, the way it was started (R2 L2 both begun: one at a time).
    return { ...base, kind: "finish", turn: heldAlg([quarterOf(next.arrows[0])], dueFrame), token: next.token, arrows: next.arrows.slice(0, 1) };
  }
  return { ...base, kind: "next", turn: formatMove(f.written[dueToken]), arrows: next.arrows };
}
