/**
 * Where a solver stops INSIDE a pair, which decides what to practise:
 *
 *   cases   in a few cases, much more than in the others: those are not known.
 *           Learn them, the dearest first.
 *   early   after the first turns, whatever the case: the pair was begun
 *           before its way was decided. Decide the whole pair first.
 *   late    before its last turns: the way is known, the hands are not ready
 *           for the end of it. Turn it in one go.
 *   mixed   none of these stands out: no more is said than that it stops.
 *
 * All of it compares a solver with themselves: one case with their other
 * cases, the beginning of a pair with the rest of it. WHETHER they stop too
 * much is not asked here (coach/findings has the seconds).
 *
 * Only timed solves: the beat of the drill makes stops of its own. Pure.
 * Measured in halts.test.ts.
 */

import { holm, mean, tTail, winsor } from "../coach/stats";
import type { F2lRow, PairRow } from "./rows";

/** A stop from this much over the time a turn may take: a gap of 0.6 s. */
export const HALT_MS = 300;
/** Turns at the beginning and at the end. */
export const ENDS = 3;
const MIN_PAIRS = 60;
const MIN_HALTS = 20;
const MIN_CASE = 5;
/** ms a case has to stand out by. */
const MIN_CASE_MS = 150;
/** The cases hold this share of the time stopped, though they are far fewer of the pairs … */
const CASES_SHARE = 0.35;
/** … or an end this share of the stops. */
const END_SHARE = 0.5;
const ALPHA = 0.01;

export interface HaltCase {
  caseId: string;
  n: number;
  /** How often it stopped. */
  halts: number;
  /** Mean ms a time, stopped or not, and more than in the other cases. */
  ms: number;
  moreMs: number;
}
export interface Halts {
  where: "cases" | "early" | "late" | "mixed";
  /** Pairs looked at, and those with a stop. */
  n: number;
  halts: number;
  /** Of the stops: within the first ENDS turns, and before the last ENDS. */
  early: number;
  late: number;
  /** The cases that stand out, the dearest first (whatever `where` says). */
  cases: HaltCase[];
  /** ms an F2L that these cases stop longer than the others. */
  casesMs: number;
  /** Chance of luck of what `where` says; 1: mixed. */
  p: number;
}

type Pair = PairRow & { halt: NonNullable<PairRow["halt"]> };

export function haltsOf(rows: readonly F2lRow[]): Halts | null {
  const solves = rows.filter((r) => r.src === "solve");
  // turns that achieved nothing: the stop belongs to the mistake
  const all = solves.flatMap((r) => r.pairs).filter((p) => p.lost === 0 && p.used >= 2 * ENDS);
  if (all.length < MIN_PAIRS) return null;
  const stopped = all.filter((p): p is Pair => !!p.halt && p.halt.ms >= HALT_MS);
  const early = stopped.filter((p) => p.halt.after <= ENDS);
  const late = stopped.filter((p) => p.used - p.halt.after <= ENDS);

  // one case against all the others, one spread for all of them
  const ms = winsor(all.map((p) => p.halt?.ms ?? 0), 0.98);
  const by = new Map<string, number[]>();
  all.forEach((p, i) => p.caseId && by.set(p.caseId, [...(by.get(p.caseId) ?? []), i]));
  const total = ms.reduce((a, b) => a + b, 0);
  let ss = 0;
  let df = 0;
  for (const l of by.values()) {
    const m = mean(l.map((i) => ms[i]));
    ss += l.reduce((a, i) => a + (ms[i] - m) ** 2, 0);
    df += l.length - 1;
  }
  const spread = Math.sqrt(ss / Math.max(1, df));
  const asked = [...by].filter(([, l]) => l.length >= MIN_CASE).map(([caseId, l]) => {
    const sum = l.reduce((a, i) => a + ms[i], 0);
    const more = sum / l.length - (total - sum) / (all.length - l.length);
    return { caseId, l, ms: sum / l.length, more, p: spread ? tTail((more - MIN_CASE_MS) / (spread / Math.sqrt(l.length)), Math.max(1, df)) : 1 };
  });
  const ps = holm(asked.map((a) => a.p));
  const out = asked.filter((_, i) => ps[i] < ALPHA).sort((a, b) => b.more * b.l.length - a.more * a.l.length);
  const cases = out.map((a): HaltCase => ({ caseId: a.caseId, n: a.l.length, halts: a.l.filter((i) => (all[i].halt?.ms ?? 0) >= HALT_MS).length, ms: a.ms, moreMs: a.more }));
  const inCases = out.reduce((a, x) => a + x.ms * x.l.length, 0);
  const base: Halts = { where: "mixed", n: all.length, halts: stopped.length, early: early.length, late: late.length, cases, casesMs: cases.reduce((a, c) => a + c.moreMs * c.n, 0) / solves.length, p: 1 };
  if (cases.length && inCases >= CASES_SHARE * total) return { ...base, where: "cases", p: Math.min(...ps) };
  if (stopped.length < MIN_HALTS) return base;

  // a stop anywhere would be within these turns so often: the places for it are not all after the same number of turns
  const end = (mine: number, places: (p: Pair) => number) => {
    const chance = stopped.map((p) => Math.min(1, places(p) / (p.used - 1)));
    const sd = Math.sqrt(chance.reduce((a, c) => a + c * (1 - c), 0));
    return tTail((mine - chance.reduce((a, b) => a + b, 0) - 0.5) / Math.max(1e-6, sd), 1e4);
  };
  const [pe, pl] = holm([end(early.length, () => ENDS), end(late.length, () => ENDS)]);
  if (pe < ALPHA && early.length >= END_SHARE * stopped.length && early.length > late.length) return { ...base, where: "early", p: pe };
  if (pl < ALPHA && late.length >= END_SHARE * stopped.length) return { ...base, where: "late", p: pl };
  return base;
}
