/**
 * The last turn, in the position before the PLL: which sticker told it
 * (recognition/lastTurn). Only said where the sticker names the very turn that
 * was made and ends the solve.
 *
 * Pure.
 */

import { type Frame, type State, applyMoves, isSolved, view } from "@wodzik/cubecore/core";
import { recognizePll } from "@wodzik/cubecore/cfop";
import { heldLetter } from "../insights/held";
import { type TimedMove, turnsOf } from "../lookahead/turns";
import { colourSide, shownBefore, stickerName } from "../recognition/lastTurn";
import type { LastLayer } from "../recognition/cues";
import { recognise, viewOf } from "../recognition/cues";
import { colourOf } from "../stepFocus";

export interface LastTurn {
  /** Between the algorithm's last turn and it. */
  waitMs: number;
  name: string;
  turn: string;
  text: string;
  hold: Frame;
  state: State;
  tokens: string[];
}
/** `state`: the cube when the OLL was done, `moves`: every turn after it. */
export function lastTurnOf(state: State, moves: readonly TimedMove[], frame: Frame, beat: number): LastTurn | null {
  const top = frame.face.U;
  let from = 0;
  while (from < moves.length && moves[from].move[0] === top) from++;
  let to = moves.length;
  while (to > from && moves[to - 1].move[0] === top) to--;
  if (to === from || to === moves.length) return null;
  const at = applyMoves(state, moves.slice(0, from).map((m) => m.move).join(" "));
  if (!isSolved(applyMoves(at, moves.slice(from).map((m) => m.move).join(" ")))) return null;
  const name = recognizePll(view(at, frame))?.id;
  if (!name) return null;
  const alg = moves.slice(from, to);
  const shown = shownBefore(name, at, alg.map((m) => m.move), frame);
  const quarters = moves.slice(to).reduce((a, m) => a + (m.move.includes("'") ? 3 : 1), 0) % 4;
  if (!shown.turn || ["", "U", "U2", "U'"][quarters] !== shown.turn) return null;
  const held = (m: string) => heldLetter(shown.hold, m);
  return {
    waitMs: moves[to].relativeMs - moves[to - 1].relativeMs,
    name,
    turn: shown.turn,
    text: `Before this ${name} perm ${stickerName(shown.ref.at)} had the colour of the ${colourSide(shown.view, shown.ref)}${colourSide(shown.view, shown.ref) === "front" || colourSide(shown.view, shown.ref) === "back" ? "" : " side"}. With your algorithm that always means ${shown.turn} at the end.`,
    hold: shown.hold,
    state: at,
    tokens: [...turnsOf(alg, beat).map((t) => held(t.quarters === 2 ? `${t.move[0]}2` : t.move)), shown.turn],
  };
}

/** What tells the case from the side it is held on; []: no such case. */
export const tellsIt = (kind: LastLayer, state: State, grip: Frame): string[] =>
  recognise(kind, viewOf(state, grip), colourOf(grip.face.U))?.cue.says.map((s) => s.text) ?? [];
