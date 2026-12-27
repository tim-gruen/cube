/** Small decisions of a round of the last-layer exercises (components/algDrill/LastLayerDrill). Pure. */

import { type State, applyMoves, statesEqual } from "@wodzik/cubecore/core";

/** Whether the case asked for is a repeat, which counts for nothing: yes, unless it says it is none (nobody has seen it, it only needs a new scramble). None asked for: a new one. */
export const isRepeat = (again?: { retry?: boolean }): boolean => (again ? (again.retry ?? true) : false);

/** Whether the cube is not where `moves` have brought it from `from`: a turn got lost, or it was turned out of sight. */
export const strayed = (now: State, from: State, moves: readonly { move: string }[]): boolean => !statesEqual(now, applyMoves(from, moves.map((m) => m.move).join(" ")));

/** A turn of the top this soon after the last one still belongs to the case just done. */
const LEFT_OVER_MS = 350;
/** The hands rested with the top not yet right: its last turn may come a little later. */
const LEFT_OVER_AFTER_REST_MS = 1200;
/**
 * The next case waits, and a turn of the top asks for it. One that comes right
 * after a case (the last turn, one too many, the U an algorithm is written
 * with) is no such question: it would uncover the next case, and its clock
 * would run while nobody looks. `since`: ms since the case ended.
 */
export const isLeftOver = (since: number, rested: boolean): boolean => since < (rested ? LEFT_OVER_AFTER_REST_MS : LEFT_OVER_MS);
