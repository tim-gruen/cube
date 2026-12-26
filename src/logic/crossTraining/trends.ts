/**
 * How it is going: the last attempts against the ones just before, so the
 * page can say "2.3 s, was 2.6 s" instead of one average over everything.
 * Medians for times (one disaster should not decide), means for move counts.
 */

export const RECENT = 10;
/** Fewer than this on either side and no comparison is made. */
export const MIN_COMPARE = 5;

export interface Trend {
  now: number | null;
  /** The ten before; null when there are too few to compare. */
  before: number | null;
  /** Oldest first, for the drawing. */
  values: number[];
}

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function trend(values: readonly (number | undefined)[], kind: "median" | "mean" = "median", shown = 30): Trend {
  const all = values.filter((v): v is number => v !== undefined && Number.isFinite(v));
  const mid = kind === "median" ? median : mean;
  const recent = all.slice(-RECENT);
  const earlier = all.slice(-2 * RECENT, -RECENT);
  return {
    now: recent.length ? mid(recent) : null,
    before: recent.length >= MIN_COMPARE && earlier.length >= MIN_COMPARE ? mid(earlier) : null,
    values: all.slice(-shown),
  };
}
