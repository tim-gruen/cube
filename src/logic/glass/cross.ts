/**
 * The four cross edges in space, for the see-through cube (components/glass):
 * where each is, which way its stickers look, which of them fit each other,
 * and which one waits.
 *
 * FIT: next to each other on the bottom, white down, in the right order; where
 * on the bottom does not matter yet. WAITS: one turn of a side puts it in,
 * fitting those, now. The theory is in docs/coach/17-cross-theory.md.
 *
 * Held terms like crossModel (x right, y up, z to the front). Pure.
 */

import { D, type CrossState, EDGES, U, bottomOffset, faceOf, turn } from "../crossCoach/crossModel";

export type Vec = readonly [number, number, number];

/** Out of the cube, for the faces U R F D L B. */
export const NORMALS: readonly Vec[] = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
/** The faces of the edge places UR UF UL UB DR DF DL DB FR FL BL BR, the one of the first sticker in front. */
const PLACES: readonly (readonly [number, number])[] = [[0, 1], [0, 2], [0, 4], [0, 5], [3, 1], [3, 2], [3, 4], [3, 5], [2, 1], [2, 4], [5, 4], [5, 1]];

export interface EdgeInSpace {
  at: Vec;
  /** The face its bottom colour looks at, and the face its side colour does. */
  bottom: number;
  side: number;
}
export function edgeInSpace(s: CrossState, edge: number): EdgeInSpace {
  const [first, second] = PLACES[s[edge] >> 1];
  const [a, b] = [NORMALS[first], NORMALS[second]];
  return { at: [a[0] + b[0], a[1] + b[1], a[2] + b[2]], bottom: s[edge] % 2 ? second : first, side: s[edge] % 2 ? first : second };
}

/** The edges that fit each other, the largest group; fewer than two is none. */
export function fitting(s: CrossState): number[] {
  let most: number[] = [];
  for (let g = 0; g < 4; g++) {
    const group = EDGES.filter((e) => bottomOffset(s, e) === g);
    if (group.length > most.length) most = group;
  }
  return most.length > 1 ? most : [];
}

/** Neighbours among those that fit. */
export const joints = (s: CrossState): [number, number][] => {
  const group = fitting(s);
  return EDGES.map((e): [number, number] => [e, (e + 1) % 4]).filter(([a, b]) => group.includes(a) && group.includes(b));
};

/** The edges that wait: one side turn puts them in, fitting, with none of the others knocked out. */
export function waiting(s: CrossState): number[] {
  const group = fitting(s);
  if (!group.length) return [];
  return EDGES.filter((e) => {
    if (group.includes(e)) return false;
    for (let m = 0; m < 18; m++) {
      if (faceOf(m) === U || faceOf(m) === D) continue;
      const next = fitting(turn(s, m));
      if (next.includes(e) && group.every((x) => next.includes(x))) return true;
    }
    return false;
  });
}
