/**
 * The last turn of a PLL, known before its first one. Through every algorithm
 * some pieces of the top layer end where they started. A side sticker of such
 * a piece has the colour of its own side when no last turn is needed, that of
 * the next side when one is: nothing has to be followed (McNeill, "The last
 * turn", docs/coach/06-coaching-evidence.md, recommendation 2 and section 4).
 *
 * Which sticker that is belongs to the algorithm and to the side it is begun
 * from, not to the case, so it is worked out from the turns, as held. An
 * algorithm without one in sight still has a fixed rule: every sticker shifts
 * by the same number of sides each time (`shift`).
 *
 * Pure.
 */

import { type Frame, FRAMES, type Move, applyMoves, invert, parseAlg, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { algEffort } from "../crossCoach/algEffort";
import { heldMove } from "../algDrill/hold";
import { sideDoneFrom } from "../algDrill/flow";
import { type Sticker, type View, viewOf } from "./cues";

export type LastTurnName = "" | "U" | "U2" | "U'";
const TURNS: readonly LastTurnName[] = ["", "U", "U2", "U'"];
/** The way a U turn goes round. */
const ROUND = "FLBR";
const SIDE_NAME = ["front", "left", "back", "right"] as const;
/** The nearest to the eyes first: the corner between the two sides. */
const NEAREST: readonly Sticker[] = [11, 12, 10, 13, 9, 14];
const sideOf = (s: Sticker) => (s < 12 ? 0 : 3);

export interface Reference {
  at: Sticker;
  /** Sides its colour is on from the sticker's own when no last turn is needed. 0: a reference sticker. */
  shift: 0 | 1 | 2 | 3;
}

/** All six side stickers in sight, of an algorithm in turns as held at its start; the ones that say it at once first. */
export function references(turns: string | readonly Move[]): Reference[] {
  const before = viewOf(applyMoves(solvedState(), invert(typeof turns === "string" ? toFaceTurns(turns).moves : turns)));
  return NEAREST.map((at) => ({ at, shift: ((ROUND.indexOf(before.stickers[at]) - sideOf(at) + 4) % 4) as Reference["shift"] })).sort((a, b) => Number(a.shift !== 0) - Number(b.shift !== 0));
}

/** The last turn this picture needs, by the sticker. */
export const turnShown = (view: View, r: Reference): LastTurnName => TURNS[(ROUND.indexOf(view.stickers[r.at]) - sideOf(r.at) - r.shift + 8) % 4];

/**
 * An algorithm as written, in turns, without turns of the top before and after
 * it: some are listed with one. Those before it only bring it into position,
 * those after it are part of the last turn, and so they are taken in what was
 * played (`shownBefore`). The rule must speak of the same turn.
 */
export function withoutTopTurns(alg: string): Move[] {
  const moves = toFaceTurns(alg.replace(/[()]/g, " ")).moves;
  let [from, to] = [0, moves.length];
  while (from < to && moves[from].family === "U") from++;
  while (to > from && moves[to - 1].family === "U") to--;
  return moves.slice(from, to);
}

/** The case before the algorithm, as it looks when no last turn is needed. */
export const viewBefore = (turns: readonly Move[]): View => viewOf(applyMoves(solvedState(), invert(turns)));

/** In the row of six, from left to right. */
const PLACE = ["far left sticker in front", "middle sticker in front", "right sticker in front", "left sticker on the right side", "middle sticker on the right side", "far right sticker on the right side"];
/** "the far left sticker in front" */
export const stickerName = (s: Sticker) => `the ${PLACE[s - 9]}`;
/** Which side the sticker's colour belongs to in this picture: "front", "left", … */
export const colourSide = (view: View, r: Reference) => SIDE_NAME[ROUND.indexOf(view.stickers[r.at])];
/** For each side its colour may belong to, what the last turn is: none first. */
export const ruleOf = (r: Reference): { side: (typeof SIDE_NAME)[number]; turn: LastTurnName }[] => TURNS.map((turn, k) => ({ side: SIDE_NAME[(sideOf(r.at) + r.shift + k) % 4], turn }));

/**
 * The hold an algorithm was begun from, of turns as the cube reports them. One
 * that is none of the user's listed ones: the side it is easiest to turn from.
 */
export function holdOf(name: string, moves: readonly string[], frame: Frame): Frame {
  const listed = sideDoneFrom("pll", name, moves, frame);
  if (listed) return listed;
  const effort = (f: Frame) => algEffort(moves.map((m) => heldMove(m, f)).join(" "));
  return FRAMES.filter((f) => f.face.D === frame.face.D).sort((a, b) => effort(a) - effort(b))[0];
}

/** What a PLL just done showed before its first turn. `state`: the cube when that turn came; `moves`: the algorithm, without turns of the top around it. */
export function shownBefore(name: string, state: Parameters<typeof viewOf>[0], moves: readonly string[], frame: Frame): { hold: Frame; view: View; ref: Reference; turn: LastTurnName } {
  const hold = holdOf(name, moves, frame);
  const view = viewOf(state, hold);
  const ref = references(parseAlg(moves.map((m) => heldMove(m, hold)).join(" ")))[0];
  return { hold, view, ref, turn: turnShown(view, ref) };
}
