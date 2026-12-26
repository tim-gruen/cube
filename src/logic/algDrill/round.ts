/** Small decisions of a round of the last-layer exercises (components/algDrill/LastLayerDrill). Pure. */

import { type State, applyMoves, statesEqual } from "@wodzik/cubecore/core";

/** Whether the case asked for is a repeat, which counts for nothing: yes, unless it says it is none (nobody has seen it, it only needs a new scramble). None asked for: a new one. */
export const isRepeat = (again?: { retry?: boolean }): boolean => (again ? (again.retry ?? true) : false);

/** Whether the cube is not where `moves` have brought it from `from`: a turn got lost, or it was turned out of sight. */
export const strayed = (now: State, from: State, moves: readonly { move: string }[]): boolean => !statesEqual(now, applyMoves(from, moves.map((m) => m.move).join(" ")));
