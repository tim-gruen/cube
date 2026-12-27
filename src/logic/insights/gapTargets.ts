/**
 * How long a gap between the steps may be at a sub-X level, as gaps (time
 * between two turns, the way a cuber counts them), not as waiting over the
 * turn allowance. From docs/coach/01-research.md §3 ("targets"); the marks
 * for 20 are ours, a little over those for 15. Rules of thumb: they decide
 * what is worth a sentence after a solve and where a focus set may stop
 * tightening, never whether a solve was good.
 *
 * levels.ts holds the coach's stage totals; these are only the gaps.
 *
 * Pure.
 */

import type { Level } from "./levels";

export interface GapTargets {
  /** Cross → first pair. */
  first: number;
  /** Between two pairs. */
  pair: number;
  /** F2L → OLL, OLL → PLL. */
  oll: number;
  pll: number;
}

export const GAP_TARGETS: Record<Level, GapTargets> = {
  20: { first: 1000, pair: 800, oll: 900, pll: 1100 },
  15: { first: 800, pair: 600, oll: 700, pll: 900 },
  12: { first: 500, pair: 450, oll: 600, pll: 800 },
  10: { first: 300, pair: 300, oll: 450, pll: 600 },
};

/**
 * Inside a pair no gap under this is a stop, however fast the rest went: the
 * turns of a pair have gaps of their own (coach/rows, lookahead/free).
 */
export const INSIDE_STOP_MS = 600;

/** A gap inside the cross up to this long is turning; longer and the plan had ended. */
export const CROSS_GAP_MS = 400;
