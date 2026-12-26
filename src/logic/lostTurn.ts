/**
 * One turn of a solve that never arrived from the cube, worked out again.
 *
 * Without it the recorded turns don't lead to a solved cube and everything
 * said about the solve is wrong (the whole of it "cross", stages of 0.00).
 * The cube was solved, so what is missing is the turn that makes the others
 * fit, and where it fits. Turns of opposite sides can change places, so it
 * may fit at a few places in a row: a turn nobody saw leaves a longer gap,
 * the place with the longest is taken, and the turn put in its middle.
 *
 * Two turns lost are not looked for: too many answers fit. Pure.
 */

import { applyMoves, isSolved, solvedState, type State, statesEqual } from "@wodzik/cubecore/core";
import { parseMove } from "./moveParser";

export interface LostTurn {
  /** Its place in the turns. */
  index: number;
  move: string;
  /** When, about. */
  relativeMs: number;
}

const TURNS = [..."URFDLB"].flatMap((f) => [f, `${f}'`]);
const inverse = (m: string) => (m.endsWith("2") ? m : m.endsWith("'") ? m.slice(0, -1) : `${m}'`);

/** Null: nothing is missing, or more than one turn is. `endMs`: when the solve ended. */
export function lostTurn(start: State, moves: readonly { move: string; relativeMs: number }[], endMs: number): LostTurn | null {
  if (!moves.length || moves.some((m) => !parseMove(m.move)) || isSolved(applyMoves(start, moves.map((m) => m.move).join(" ")))) return null;
  // what the cube must be like before the turns from i on, for them to solve it
  const need: State[] = [];
  need[moves.length] = solvedState();
  for (let i = moves.length - 1; i >= 0; i--) need[i] = applyMoves(need[i + 1], inverse(moves[i].move));
  let best: (LostTurn & { gap: number }) | null = null;
  let at = start;
  for (let i = 0; i <= moves.length; i++) {
    const before = i > 0 ? moves[i - 1].relativeMs : 0;
    const after = i < moves.length ? moves[i].relativeMs : Math.max(endMs, before);
    // the first turn starts the clock: what was lost before it is not part of the solve
    if (i > 0 && (!best || after - before > best.gap))
      for (const move of TURNS)
        if (statesEqual(applyMoves(at, move), need[i])) best = { index: i, move, relativeMs: i < moves.length ? Math.round((before + after) / 2) : after, gap: after - before };
    if (i < moves.length) at = applyMoves(at, moves[i].move);
  }
  return best && { index: best.index, move: best.move, relativeMs: best.relativeMs };
}
