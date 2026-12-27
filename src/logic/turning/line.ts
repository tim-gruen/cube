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

/** `should`: what each turn after the first should take, ms. `labels`: the turns' letters above them. */
export function repLine(times: readonly number[], should: readonly number[], colour: string, labels?: readonly string[]): SolveLinePart[] {
  if (!times.length) return [];
  const lead = Math.round(should.length ? should.reduce((a, b) => a + b, 0) / should.length : 200);
  const at = (t: number) => lead + t - times[0];
  const out: SolveLinePart[] = [{ from: 0, to: lead, colour, label: labels?.[0] }];
  let longest: SolveLinePart | null = null;
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1];
    const solid = gap <= should[i - 1] * SLACK ? gap : Math.min(gap, should[i - 1]);
    const from = at(times[i]) - solid;
    if (gap > solid) {
      const hole = { from: at(times[i - 1]), to: from };
      out.push(hole);
      if (hole.to - hole.from >= WORTH_SAYING_MS && (!longest || hole.to - hole.from > longest.to - longest.from)) longest = hole;
    }
    out.push({ from, to: at(times[i]), colour, label: labels?.[i] });
  }
  if (longest && labels) longest.label = `${((longest.to - longest.from) / 1000).toFixed(1)} s`;
  return out;
}

/** Any try of an algorithm: what a turn of it usually took stands for what it should take. */
export function tryLine(times: readonly number[], colour: string): SolveLinePart[] {
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  if (gaps.length < 3) return [];
  const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  return repLine(times, gaps.map(() => usual * 1.3), colour);
}
