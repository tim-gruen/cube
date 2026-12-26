/**
 * Which turn finished the step?
 *
 * Asked for every position the cube went through, not only the newest one:
 * two turns can arrive together, and someone who runs straight on into the
 * next step has turned again before a late answer comes back. Looking at the
 * newest position only, such an attempt was never finished, and lost.
 */

import { type Frame, type State, applyMoves, statesEqual } from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { type TrainerDef, doneLocally } from "../trainerCatalog";

export interface Watched {
  def: TrainerDef;
  frame: Frame;
  variant: string;
  slots: readonly F2LSlot[];
  caseState: State;
}

/** Whether the cube has been in `state` at some point of these turns: a state it reports that it never was in means a turn was lost. */
export function passesThrough(from: State, moves: readonly { move: string }[], state: State): boolean {
  let at = from;
  return statesEqual(at, state) || moves.some((m) => statesEqual((at = applyMoves(at, m.move)), state));
}

/**
 * The positions after `checked` turns, with the turns made to reach each and
 * whether the step is done there (null: only the solver can tell). Ends with
 * the first one that is done.
 */
export function unchecked(a: Watched, moves: readonly { move: string }[], checked: number): { turns: number; state: State; done: boolean | null }[] {
  const out: { turns: number; state: State; done: boolean | null }[] = [];
  let state = a.caseState;
  for (let i = 0; i < moves.length; i++) {
    state = applyMoves(state, moves[i].move);
    if (i < checked) continue;
    const done = doneLocally(a.def, state, a.frame, a.variant, a.slots);
    out.push({ turns: i + 1, state, done });
    if (done) break;
  }
  return out;
}
