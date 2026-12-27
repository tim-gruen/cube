/**
 * Where the two pieces of a pair are, as two small numbers: position × 3 (2)
 * + how it is turned. What a pair takes depends on nothing but this and which
 * slots are filled, so it is what solutions are remembered by (good.ts), and
 * what "in view" and "joined" are read from.
 *
 * Pure; states are seen with the cross on D (`view`).
 */

import { CORNER_FACELETS, EDGE_FACELETS, type State, checks } from "@wodzik/cubecore/core";
import type { PairSlot } from "../lookahead/turns";

export interface PairAt {
  /** Corner position × 3 + twist, positions as in cubecore's cubies: 0–3 on top (URF UFL ULB UBR), 4–7 below (DFR DLF DBL DRB). */
  corner: number;
  /** Edge position × 2 + flip: 0–3 on top (UR UF UL UB), 8–11 in the slots (FR FL BL BR). */
  edge: number;
}

const colour = (sticker: number) => Math.floor(sticker / 9);
const CENTRE = Object.fromEntries((["U", "R", "F", "D", "L", "B"] as const).map((f) => [f, checks.centerIdx(f)]));
const CORNER_SLOT: readonly (PairSlot | null)[] = [null, null, null, null, "FR", "FL", "BL", "BR"];
const EDGE_SLOT: readonly (PairSlot | null)[] = [null, null, null, null, null, null, null, null, "FR", "FL", "BL", "BR"];

export function pairAt(v: State, slot: PairSlot): PairAt | null {
  const [a, b, d] = [colour(v[CENTRE[slot[0]]]), colour(v[CENTRE[slot[1]]]), colour(v[CENTRE.D])];
  const cornerSet = (1 << a) | (1 << b) | (1 << d);
  const edgeSet = (1 << a) | (1 << b);
  let corner = -1;
  let edge = -1;
  for (let i = 0; i < 8 && corner < 0; i++) {
    const [x, y, z] = CORNER_FACELETS[i];
    const c = [colour(v[x]), colour(v[y]), colour(v[z])];
    if (((1 << c[0]) | (1 << c[1]) | (1 << c[2])) === cornerSet) corner = i * 3 + c.indexOf(d);
  }
  for (let i = 0; i < 12 && edge < 0; i++) {
    const [x, y] = EDGE_FACELETS[i];
    const c = [colour(v[x]), colour(v[y])];
    if (((1 << c[0]) | (1 << c[1])) === edgeSet) edge = i * 2 + (c[0] === a ? 0 : 1);
  }
  return corner < 0 || edge < 0 ? null : { corner, edge };
}

/** The slot a piece is in; null: on top (or, an edge, at the bottom). */
export const cornerSlot = (p: PairAt) => CORNER_SLOT[Math.floor(p.corner / 3)];
export const edgeSlot = (p: PairAt) => EDGE_SLOT[p.edge >> 1];
/** Both pieces in the top layer. */
export const onTop = (p: PairAt) => p.corner < 12 && p.edge < 8;

/** Corner and edge side by side on top, their colours matching: only to be put in. */
export function joined(v: State, p: PairAt): boolean {
  if (!onTop(p)) return false;
  const [cu, c1, c2] = CORNER_FACELETS[Math.floor(p.corner / 3)];
  const [eu, es] = EDGE_FACELETS[p.edge >> 1];
  // the side of the edge has to be one of the corner's: nine stickers to a face
  const side = [c1, c2].find((x) => Math.floor(x / 9) === Math.floor(es / 9));
  return side !== undefined && colour(v[cu]) === colour(v[eu]) && colour(v[side]) === colour(v[es]);
}
