/**
 * One repetition as the parts of a SolveLine: a turn is solid for as long as it
 * should take beside the others, whatever is over that is an empty gap. An even
 * repetition is one solid strip, a late finger a hole in it.
 *
 * The cube reports when a turn is finished, not when it begins: the first one
 * is drawn as long as a usual one.
 *
 * Pure.
 */

import type { SolveLinePart } from "../../components/SolveLine";

/** Up to this many times what it should take a turn is drawn without a hole. */
const SLACK = 1.25;
/** From this length on a hole is given its time. */
const WORTH_SAYING_MS = 100;

export interface Rhythm {
  times: readonly number[];
  /** What each turn after the first should take, ms. */
  should: readonly number[];
  /** How long the first turn is drawn; left out: as the shortest of the others. */
  lead?: number;
  /** A half turn done as two turns: from its first quarter to its second, and how much of that was waiting. By turn. */
  halves?: readonly ({ inner: number; wait: number } | null)[];
}
/** `labels`: the turns' letters above them. */
export function repLine({ times, should, lead: asked, halves }: Rhythm, colour: string, labels?: readonly string[]): SolveLinePart[] {
  if (!times.length) return [];
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  const lead = Math.round(asked ?? (gaps.length ? Math.min(...gaps, ...should) : 200));
  const at = (t: number) => lead + t - times[0];
  const out: SolveLinePart[] = [{ from: 0, to: lead, colour, label: labels?.[0] }];
  let longest: SolveLinePart | null = null;
  const hole = (from: number, to: number) => {
    const part = { from, to };
    out.push(part);
    if (to - from >= WORTH_SAYING_MS && (!longest || to - from > longest.to - longest.from)) longest = part;
  };
  gaps.forEach((gap, k) => {
    const end = at(times[k + 1]);
    const two = halves?.[k + 1];
    // (what is before a half turn's first quarter is its own gap)
    const own = two ? gap - two.inner : gap;
    const solid = own <= should[k] * SLACK ? own : Math.min(own, should[k]);
    const start = end - gap + own - solid;
    if (own > solid) hole(end - gap, start);
    out.push({ from: start, to: start + solid, colour, label: labels?.[k + 1] });
    if (two) {
      hole(start + solid, start + solid + two.wait);
      out.push({ from: start + solid + two.wait, to: end, colour });
    }
  });
  if (longest && labels) (longest as SolveLinePart).label = `${(((longest as SolveLinePart).to - (longest as SolveLinePart).from) / 1000).toFixed(1)} s`;
  return out;
}

/** Any try of an algorithm: what a turn of it usually took stands for what it should take. */
export function tryLine(times: readonly number[], colour: string): SolveLinePart[] {
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  if (gaps.length < 3) return [];
  const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  return repLine({ times, should: gaps.map(() => usual * 1.3) }, colour);
}
