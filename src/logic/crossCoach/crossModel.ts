/**
 * The cross alone, as small numbers: where the four bottom edges are and what
 * the 18 face turns do to them. The coach looks at up to thousands of
 * sequences; four numbers are much cheaper to turn than 54 stickers.
 *
 * Everything here is in HELD terms (cross on D, `reframe(state, frame)`), and
 * a move is an index 0..17: face (U R F D L B) × 3 + (quarter, half, prime).
 * An edge is position × 2 + flip, positions as in cubecore's cubies.
 */

import { type Face, type Move, type State, applyMove, formatMove, parseAlg, solvedState, toCubies } from "@wodzik/cubecore/core";

export const FACE_ORDER: readonly Face[] = ["U", "R", "F", "D", "L", "B"];
export const U = 0;
export const R = 1;
export const F = 2;
export const D = 3;
export const L = 4;
export const B = 5;

export const MOVES: readonly Move[] = FACE_ORDER.flatMap((family) => ([1, 2, -1] as const).map((amount) => ({ family, amount })));
export const TOKENS: readonly string[] = MOVES.map(formatMove);

export const faceOf = (m: number): number => Math.floor(m / 3);
export const isHalf = (m: number): boolean => m % 3 === 1;
export const isOpposite = (a: number, b: number): boolean => Math.abs(faceOf(a) - faceOf(b)) === 3;

/** The index of a face turn; throws on anything else (a slice or a rotation is not a turn the coach knows). */
export function moveIndex(move: Move): number {
  const i = MOVES.findIndex((m) => m.family === move.family && m.amount === move.amount);
  if (i < 0) throw new Error(`Not a face turn: ${formatMove(move)}`);
  return i;
}
export const parseTokens = (tokens: readonly string[]): number[] => parseAlg(tokens.join(" ")).map(moveIndex);
export const tokensOf = (moves: readonly number[]): string[] => moves.map((m) => TOKENS[m]);

/** The held side each cross edge belongs to, in the order of CrossState: DR DF DL DB. */
export const CROSS_SIDES: readonly Face[] = ["R", "F", "L", "B"];
export const EDGES = [0, 1, 2, 3] as const;
const CROSS_IDS = [4, 5, 6, 7];

/** Position × 2 + flip of DR, DF, DL, DB. */
export type CrossState = readonly [number, number, number, number];
export const CROSS_HOME: CrossState = [8, 10, 12, 14];

// Derived from cubecore's own geometry, no hand-typed tables.
const NEXT = new Uint8Array(24 * 18);
MOVES.forEach((move, m) => {
  const c = toCubies(applyMove(solvedState(), move))!;
  c.ep.forEach((from, to) => {
    for (const flip of [0, 1]) NEXT[(from * 2 + flip) * 18 + m] = to * 2 + ((flip + c.eo[to]) % 2);
  });
});

/** The cross edges of a held state; null when it is not a cube with its centres at home. */
export function readCross(held: State): CrossState | null {
  const c = toCubies(held);
  if (!c || c.frame.id !== 0) return null;
  const at = (id: number) => {
    const pos = c.ep.indexOf(id);
    return pos * 2 + c.eo[pos];
  };
  return [at(CROSS_IDS[0]), at(CROSS_IDS[1]), at(CROSS_IDS[2]), at(CROSS_IDS[3])];
}

export const turn = (s: CrossState, m: number): CrossState => [NEXT[s[0] * 18 + m], NEXT[s[1] * 18 + m], NEXT[s[2] * 18 + m], NEXT[s[3] * 18 + m]];
export const turnAll = (s: CrossState, moves: readonly number[]): CrossState => moves.reduce(turn, s);
export const crossKey = (s: CrossState): number => ((s[0] * 24 + s[1]) * 24 + s[2]) * 24 + s[3];
export const sameCross = (a: CrossState, b: CrossState): boolean => crossKey(a) === crossKey(b);
export const isCrossDone = (s: CrossState): boolean => sameCross(s, CROSS_HOME);

/** Places on the bottom (DF DR DB DL), in the order a D turn moves them. */
const RING = [5, 4, 7, 6];
/**
 * How many D turns an edge is past its own centre (0..3), or null when it is
 * not on the bottom the right way round. Edges with the same number are right
 * relative to each other.
 */
export function bottomOffset(s: CrossState, edge: number): number | null {
  const at = RING.indexOf(s[edge] >> 1);
  if (at < 0 || s[edge] % 2) return null;
  return (at - RING.indexOf(CROSS_IDS[edge]) + 4) % 4;
}
