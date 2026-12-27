/** A pair's corner and edge under turns, as numbers: place × 3 (2) + twist (flip), as crossModel does it for the cross. Cross down. */

import { type Move, type State, applyMoves, solvedState, toCubies } from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { MOVES } from "../crossCoach/crossModel";

export const SLOTS: readonly F2LSlot[] = ["FR", "FL", "BL", "BR"];

const CORNER_NEXT = new Uint8Array(24 * 18);
const EDGE_NEXT = new Uint8Array(24 * 18);
MOVES.forEach((move: Move, m) => {
  const c = toCubies(applyMoves(solvedState(), [move]))!;
  c.cp.forEach((from, to) => {
    for (let o = 0; o < 3; o++) CORNER_NEXT[(from * 3 + o) * 18 + m] = to * 3 + ((o + c.co[to]) % 3);
  });
  c.ep.forEach((from, to) => {
    for (let o = 0; o < 2; o++) EDGE_NEXT[(from * 2 + o) * 18 + m] = to * 2 + ((o + c.eo[to]) % 2);
  });
});
export const cornerTurn = (v: number, m: number) => CORNER_NEXT[v * 18 + m];
export const edgeTurn = (v: number, m: number) => EDGE_NEXT[v * 18 + m];

export interface Pieces {
  corner: number;
  edge: number;
}
/** Where a slot's corner and edge are (`held`: cross down). */
export function piecesOf(held: State, slot: F2LSlot): Pieces | null {
  const c = toCubies(held);
  if (!c) return null;
  const i = SLOTS.indexOf(slot);
  const [cp, ep] = [c.cp.indexOf(4 + i), c.ep.indexOf(8 + i)];
  return { corner: cp * 3 + c.co[cp], edge: ep * 2 + c.eo[ep] };
}
