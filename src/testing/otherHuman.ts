/**
 * A second made-up solver with other assumptions than human.ts, HELD BACK: no
 * rule or typical value of the coach is chosen by looking at it, it is only
 * run at the end, next to the first (docs/coach/07-simulated-learners.md). What
 * the coach gets right with one and not with the other was learned from a
 * made-up solver and not from solving.
 *
 * Different on purpose:
 *   - its waits are fitted to the video reconstructions of 16 solvers (Boyce &
 *     Storm, some four solves each), not to one solver's 1,000 solves: more
 *     waiting in F2L, most of it before the first pair, less in the cross;
 *   - four gaps in ten are no wait at all, the others have a long tail
 *     (exponential), where the first solver's are lognormal around a usual one;
 *   - a stop is rarer and longer, and mostly in the first half of a step;
 *   - turning is steadier, a solve's waiting changes more from solve to solve;
 *   - the pair with the fewest turns is taken, so the last ones are the hard ones;
 *   - half as many turns are taken back, and big mishaps come twice as often.
 * DEV ONLY.
 */

import { type HumanSkills, type Nature, humanAt } from "./human";
import { SLOTS } from "./madeSolve";

const NONE = 0.4;
export const OTHER: Nature = {
  gap: (r, over) => (r.next() < NONE ? r.spread(170, 0.3) : 300 - Math.log(1 - r.next()) * (over / (1 - NONE))),
  turnCv: 0.4,
  form: { turn: 0.04, wait: 0.3 },
  stopShare: 0.35,
  stopAt: (r, n) => 1 + Math.floor(r.next() * r.next() * (n - 1)),
  choice: 2,
};

/** A solver of this average without a weakness: shares of the solve time, from the same source. */
export function otherAt(averageMs: number): HumanSkills {
  const s = humanAt(averageMs);
  const T = averageMs;
  return {
    ...s,
    "cross-stop": T * 0.03,
    "first-pair": T * 0.036,
    ...Object.fromEntries(SLOTS.map((x, i) => [`look:${x}`, T * [0.024, 0.026, 0.03, 0.032][i]])),
    inside: T * 0.013,
    "turn:f2l": s["turn:f2l"] * 0.98,
    "see:oll": T * 0.03,
    "see:pll": T * 0.034,
    slips: s.slips / 2,
    big: s.big * 2,
  };
}
