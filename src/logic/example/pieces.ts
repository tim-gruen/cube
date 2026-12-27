/**
 * The pieces of a pair turned as two small numbers (f2lPatterns/where), and
 * how well a solver sees them: what the search over thousands of orders needs
 * without turning 54 stickers each time.
 *
 * How well a piece is seen is a rule of thumb: on top everything shows one
 * sticker, in front and on the right both; the slot at the back left shows
 * nothing.
 *
 * Pure.
 */

import { CORNER_FACELETS, EDGE_FACELETS, type State, applyMove, checks, solvedState } from "@wodzik/cubecore/core";
import { type PairAt, pairAt } from "../f2lPatterns/where";
import type { PairSlot } from "../lookahead/turns";
import { MOVES, TOKENS } from "../crossCoach/crossModel";

const CORNER = new Uint8Array(24 * 18);
const EDGE = new Uint8Array(24 * 18);
MOVES.forEach((move, m) => {
  const after = applyMove(solvedState(), move);
  const to = new Map<number, number>();
  after.forEach((sticker, facelet) => to.set(sticker, facelet));
  const code = (table: readonly (readonly number[])[], size: number, facelet: number) => {
    const p = table.findIndex((fs) => fs.includes(facelet));
    return p * size + table[p].indexOf(facelet);
  };
  CORNER_FACELETS.forEach((fs, p) => fs.forEach((f, t) => (CORNER[(p * 3 + t) * 18 + m] = code(CORNER_FACELETS, 3, to.get(f)!))));
  EDGE_FACELETS.forEach((fs, p) => fs.forEach((f, t) => (EDGE[(p * 2 + t) * 18 + m] = code(EDGE_FACELETS, 2, to.get(f)!))));
});

const INDEX = new Map(TOKENS.map((t, i) => [t, i]));
export const indexOf = (token: string): number => INDEX.get(token)!;
export const turnPair = (p: PairAt, m: number): PairAt => ({ corner: CORNER[p.corner * 18 + m], edge: EDGE[p.edge * 18 + m] });

export type Pairs = Partial<Record<PairSlot, PairAt>>;
export function openPairs(v: State): Pairs {
  const out: Pairs = {};
  for (const s of checks.SLOTS) {
    const at = checks.pairSolved(v, s) ? null : pairAt(v, s);
    if (at) out[s] = at;
  }
  return out;
}

/** 0 seen at a glance … 1 out of sight. URF UFL ULB UBR, DFR DLF DBL DRB. */
const CORNER_HIDDEN = [0, 0.1, 0.4, 0.2, 0.1, 0.4, 1, 0.6];
/** UR UF UL UB, four at the bottom, FR FL BL BR. */
const EDGE_HIDDEN = [0, 0, 0.3, 0.3, 1, 1, 1, 1, 0.1, 0.3, 1, 0.5];
export const hidden = (p: PairAt): number => CORNER_HIDDEN[Math.floor(p.corner / 3)] + EDGE_HIDDEN[p.edge >> 1];
