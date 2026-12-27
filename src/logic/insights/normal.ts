/**
 * What is NORMAL at an average, for telling somebody that they lose time
 * somewhere. Not the table of levels.ts: that says what a sub-12 solve is made
 * of, so what to aim for; this says what people of 12 to 19 s have, and how
 * far they differ. Calling something a weakness needs the second: of twenty
 * solvers without it, nineteen should be under `most`.
 *
 * Waits are shares of the solve time, counted as in the facts (what a gap has
 * over TURN_ALLOWANCE_MS). Two sources, and both are thin
 * (docs/coach/07-simulated-learners.md):
 *
 *   H  1,000 smart-cube solves of ONE solver at 19.3 s: every part here
 *   B  69 solves of 16 solvers from video, four each: only whole pauses, by
 *      stage. The one source for how far PEOPLE differ
 *
 *   cross stops     H 4.4 %; B 4.7 % in whole gaps, and people differ by nearly
 *                   all of it. `most` leaves out about one real solver in
 *                   eight: they do stop there, more than most
 *   before, inside  H 7 and 5 %; B has the two together, some 11 %, and people
 *                   differ by a quarter
 *   seeing OLL, PLL H 6 % together; B: pauses in the last layer, a fifth
 *   auf, mistakes   ONE person (H), and the spread is a guess
 *
 * At 12 and 15 s only B says anything, so the shares are the same at every
 * average: a rule of thumb, and the evidence of a finding says so. Where the
 * solver can be compared with their own other pairs or cases, that is done instead.
 *
 * Pure.
 */

export interface Normal {
  usual: number;
  /** Nineteen in twenty are under it. */
  most: number;
}
export type NormalId = "crossStop" | "beforePairs" | "insidePairs" | "seeOll" | "seePll" | "seeBoth" | "auf" | "mistakes";

/** % of the solve time. */
const SHARE: Record<NormalId, readonly [usual: number, most: number]> = {
  crossStop: [3.7, 5.5],
  beforePairs: [6.8, 10],
  insidePairs: [5.3, 7.5],
  seeOll: [2.7, 3.9],
  seePll: [3.1, 4.3],
  seeBoth: [5.8, 7.3],
  auf: [1, 2.2],
  mistakes: [4.8, 5.8],
};
/** ms a solve at this average. */
export const normalAt = (averageMs: number, id: NormalId): Normal => ({ usual: (SHARE[id][0] / 100) * averageMs, most: (SHARE[id][1] / 100) * averageMs });

/** F2Ls with turns that achieve nothing: H takes something back in nearly every solve, in most of them during F2L. ONE person. */
export const NORMAL_FILLER = 0.6;
/** ms a turn in F2L, over the table's: it leaves out that one person's slower turning (a tenth). */
export const NORMAL_TURN = { usual: 1.1, most: 1.15 };
