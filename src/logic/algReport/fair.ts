/**
 * What an algorithm may take THIS user: how hard its turns are, scaled to how
 * fast they turn everything else.
 *
 *   ms from the first turn to the last = a + b · written turns + c · effort
 *
 * `effort` is the finger model of crossCoach/algEffort: which finger and wrist
 * does each turn, half turns, slices, wide turns, regrips. The three numbers
 * are fitted to all of the user's own algorithms, each weighing as much as it
 * was seen, and one that stands far off counts less (Huber's weights): the few
 * slow ones must not make "slow" normal. An algorithm is always judged by a
 * fit it is not part of, or a common one would excuse itself.
 *
 * What is left over is slow for how easy it is, OR a gap in the model. One
 * person's times cannot tell those apart.
 *
 * Pure.
 */

import { algEffort } from "../crossCoach/algEffort";
import { isRotation } from "../algDrill/turns";

export interface Point {
  id: string;
  turns: number;
  effort: number;
  ms: number;
  /** How much it counts: how often it was seen. */
  weight: number;
}
/** a, b, c. */
export type Fit = readonly [number, number, number];

/** Seen more often than this it counts no more: the fit is about algorithms, not about one. */
const MOST_WEIGHT = 8;
const HUBER = 1.5;
/** Fewer algorithms than this: a pace a turn, no more. */
export const MIN_POINTS = 8;

const effortCache = new Map<string, number>();
export function effortOfTokens(tokens: readonly string[]): number {
  const text = tokens.join(" ");
  let e = effortCache.get(text);
  if (e === undefined) effortCache.set(text, (e = algEffort(text)));
  return e;
}
export const turnsOf = (tokens: readonly string[]): number => tokens.filter((t) => !isRotation(t)).length;
export const fairOf = (fit: Fit, x: Pick<Point, "turns" | "effort">): number => fit[0] + fit[1] * x.turns + fit[2] * x.effort;

/** Weighted least squares with a small pull towards 0 for b and c, so that the two, which go together, do not run apart. */
function solve(points: readonly Point[], weights: readonly number[]): Fit {
  const A = [0, 1, 2].map(() => [0, 0, 0, 0]);
  points.forEach((p, i) => {
    const row = [1, p.turns, p.effort];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) A[r][c] += weights[i] * row[r] * row[c];
      A[r][3] += weights[i] * row[r] * p.ms;
    }
  });
  const total = weights.reduce((a, w) => a + w, 0);
  A[1][1] += total * 0.05;
  A[2][2] += total * 0.05;
  for (let c = 0; c < 3; c++) {
    const p = [0, 1, 2].slice(c).reduce((a, b) => (Math.abs(A[b][c]) > Math.abs(A[a][c]) ? b : a), c);
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 3; r++) if (r !== c) for (let k = 3; k >= c; k--) A[r][k] -= (A[r][c] / A[c][c]) * A[c][k];
  }
  return [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]];
}

const median = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;

/** Null: too few algorithms. */
export function fitPace(points: readonly Point[]): Fit | null {
  if (points.length < 3) return null;
  if (points.length < MIN_POINTS) return [0, median(points.map((p) => p.ms / p.turns)), 0];
  // Relative errors: a long algorithm may be off by more. Relative to the fit and
  // not to the time itself, or every fast one would count more for being fast and
  // most algorithms would come out as slow.
  const count = points.map((p) => Math.min(p.weight, MOST_WEIGHT));
  const at = (fit: Fit, p: Point) => Math.max(1, fairOf(fit, p));
  let fit = solve(points, points.map((p, i) => count[i] / p.ms ** 2));
  for (let k = 0; k < 30; k++) {
    const off = points.map((p) => Math.abs(p.ms / at(fit, p) - 1));
    const s = Math.max(0.02, median(off) * 1.48);
    fit = solve(points, points.map((p, i) => (count[i] / at(fit, p) ** 2) * Math.min(1, (HUBER * s) / Math.max(off[i], 1e-9))));
  }
  // half of what was turned is over it, half under
  const off = points.map((p, i) => ({ r: p.ms / at(fit, p), w: count[i] })).sort((a, b) => a.r - b.r);
  let left = count.reduce((a, w) => a + w, 0) / 2;
  const middle = off.find((o) => (left -= o.w) <= 0)!.r;
  return [fit[0] * middle, fit[1] * middle, fit[2] * middle];
}
