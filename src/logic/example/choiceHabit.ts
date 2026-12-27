/**
 * Pair choice over many F2Ls: how often a clearly easier pair was passed over
 * (choice.ts), what it cost, and which ones. One solve says nothing: anybody
 * misses one now and then. So a habit is only named when
 *
 *   1. there were enough such pairs (MIN_THERE), and enough were passed over;
 *   2. it is more than USUAL allows, or one kind of them is passed over much
 *      more often than the others: less than ALPHA chance of luck, after
 *      Holm's correction over all the questions;
 *   3. it costs enough turns an F2L (MIN_COST);
 *   4. the newest F2Ls still show it.
 *
 * The kinds: easy pairs at the back, pairs already joined, a pair the whole
 * cube was turned for. If none stands out, that is the answer: any easy pair
 * is overlooked. (Taking a pair with a stuck piece instead is no kind of its
 * own: nearly every pair that is clearly harder has one.)
 *
 * What stays in view after the pair is not asked: whichever pair is taken,
 * another one lies in view 98 times in 100 (docs/coach/12-example-solves.md),
 * so nothing could ever be said about it. The waits before the pair and before
 * the one after it are measured, and only told when they are clearly longer.
 *
 * What is usual no source gives; USUAL is a rule of thumb. Someone who took
 * any open pair without looking would pass over about four in ten.
 *
 * Pure. Measured in choice.test.ts.
 */

import { binomialTail, holm, mean, pAbove, tTail } from "../coach/stats";
import type { F2lRow, PairRow } from "../f2lPatterns/rows";
import type { PairSlot } from "../lookahead/turns";
import type { Choice } from "./choice";

export const MIN_THERE = 20;
const MIN_PASSED = 8;
export const USUAL = 0.25;
const ALPHA = 0.01;
const MIN_COST = 0.3;
/** A kind: so many of it and of the others, so much more often. */
const MIN_KIND = 10;
/** A stop is longer by at least this many turns' time. */
const LONGER = 0.5;
const MORE = 0.25;
/** Solves shown as examples, at most. */
const EXAMPLES = 5;

export type ChoiceKind = "any" | "back" | "joined" | "turned";
export interface ChoiceHabit {
  kind: ChoiceKind;
  /** Times such a pair was there, and was passed over. */
  n: number;
  passed: number;
  f2ls: number;
  /** Turns it cost, each time. */
  turns: number;
  /** Waited longer before the pairs taken instead, in turns; null: no clear difference. */
  wait: number | null;
  /** … before the pair after those. */
  after: number | null;
  p: number;
  /** Turns an F2L. */
  cost: number;
  /** F2Ls it was so in, the dearest first; `slot`: the pair taken, by its colours. */
  examples: { id: string; src: F2lRow["src"]; slot: PairSlot }[];
}

interface Seen {
  c: Choice;
  p: PairRow;
  row: F2lRow;
  recent: boolean;
}

const rate = (xs: readonly Seen[]) => xs.filter((x) => x.c.passed).length / Math.max(1, xs.length);
/** One share more than another only by luck (normal curve, continuity correction). */
function pMore(a: number, n1: number, b: number, n0: number): number {
  const q = (a + b) / (n1 + n0);
  if (q <= 0 || q >= 1) return 1;
  return tTail((a / n1 - b / n0 - (1 / n1 + 1 / n0) / 2) / Math.sqrt(q * (1 - q) * (1 / n1 + 1 / n0)), 1e4);
}

const CAP = 12;
interface Placed {
  row: F2lRow;
  p: PairRow;
}
const nextOf = (x: Placed): Placed[] => {
  const p = x.row.pairs[x.row.pairs.indexOf(x.p) + 1];
  return p ? [{ row: x.row, p }] : [];
};
/** How much longer the waits before these pairs were than what is usual for their place in the order, one by one. */
function longer(rows: readonly F2lRow[], mine: readonly Placed[]): number[] {
  const out = new Set(mine.map((x) => x.p));
  const key = (x: Placed) => `${x.row.src}${x.p.n}`;
  const usual = new Map<string, number[]>();
  for (const row of rows) for (const p of row.pairs) if (p.wait !== null && !out.has(p)) usual.set(key({ row, p }), [...(usual.get(key({ row, p })) ?? []), Math.min(CAP, p.wait)]);
  return mine.flatMap((x) => (x.p.wait === null || !usual.has(key(x)) ? [] : [Math.min(CAP, x.p.wait) - mean(usual.get(key(x))!)]));
}
const clearly = (more: readonly number[], than: number, alpha: number) => (more.length >= MIN_KIND && pAbove([...more], than) < alpha ? mean(more) : null);

/** `rows`: newest first. */
export function choiceHabit(rows: readonly F2lRow[]): ChoiceHabit | null {
  const third = Math.max(10, rows.length / 3);
  const all = rows.flatMap((row, i) => row.pairs.flatMap((p): Seen[] => (p.choice ? [{ c: p.choice, p, row, recent: i < third }] : [])));
  const passed = all.filter((x) => x.c.passed);
  if (all.length < MIN_THERE || passed.length < MIN_PASSED) return null;

  interface Asked {
    kind: ChoiceKind;
    xs: Seen[];
    p: number;
    ok: boolean;
  }
  const asked: Asked[] = [{ kind: "any", xs: all, p: binomialTail(passed.length, all.length, USUAL), ok: rate(all) > USUAL }];
  // which easy pairs are passed over
  for (const [kind, is, known] of [
    ["back", (x: Seen) => x.c.held?.[0] === "B", (x: Seen) => x.c.held !== null],
    ["joined", (x: Seen) => x.c.joined, () => true],
  ] as const) {
    const pool = all.filter(known);
    const [mine, rest] = [pool.filter(is), pool.filter((x) => !is(x))];
    if (mine.length < MIN_KIND || rest.length < MIN_KIND) continue;
    const [a, b] = [mine.filter((x) => x.c.passed).length, rest.filter((x) => x.c.passed).length];
    asked.push({ kind, xs: mine, p: pMore(a, mine.length, b, rest.length), ok: rate(mine) - rate(rest) >= MORE });
  }
  // what is taken instead
  const taken = all.filter((x) => !x.c.passed);
  const turned = passed.filter((x) => x.p.turned);
  if (taken.length >= MIN_KIND) {
    const b = taken.filter((x) => x.p.turned).length;
    asked.push({ kind: "turned", xs: all, p: pMore(turned.length, passed.length, b, taken.length), ok: turned.length * 2 >= passed.length && turned.length / passed.length - b / taken.length >= MORE });
  }
  const ps = holm(asked.map((a) => a.p));
  const found = asked
    .map((a, i) => ({ ...a, p: ps[i] }))
    .filter((a) => {
      if (!a.ok || a.p >= ALPHA) return false;
      const newest = a.xs.filter((x) => x.recent);
      return rate(a.xs) >= USUAL / 1.5 && (newest.length < MIN_KIND || rate(newest) >= rate(a.xs) / 2);
    })
    // a kind says more than "any"
    .sort((a, b) => Number(a.kind === "any") - Number(b.kind === "any") || a.p - b.p)[0];
  if (!found) return null;
  const mine = found.xs.filter((x) => x.c.passed);
  const cost = mine.reduce((a, x) => a + x.c.saves, 0) / rows.length;
  if (mine.length < MIN_PASSED || cost < MIN_COST) return null;

  const kindOf = (x: Seen) => found.kind !== "turned" || x.p.turned;
  return {
    kind: found.kind,
    n: found.xs.length,
    passed: mine.length,
    f2ls: rows.length,
    turns: mean(mine.map((x) => x.c.saves)),
    wait: clearly(longer(rows, mine), LONGER, ALPHA),
    after: clearly(longer(rows, mine.flatMap(nextOf)), LONGER, ALPHA),
    p: found.p,
    cost,
    examples: mine
      .filter(kindOf)
      .sort((a, b) => Number(b.row.src === "solve") - Number(a.row.src === "solve") || b.c.saves - a.c.saves || b.row.at - a.row.at)
      .slice(0, EXAMPLES)
      .map((x) => ({ id: x.row.id, src: x.row.src, slot: x.p.slot })),
  };
}

const TITLE: Record<ChoiceKind, string> = {
  any: "You often take a harder pair while an easy one is ready.",
  back: "You often leave an easy pair at the back for later.",
  joined: "You often pass over a pair that is already joined.",
  turned: "You often turn the whole cube for a pair while an easier one is ready.",
};
export function choiceText(h: ChoiceHabit): { title: string; line: string; counts: string } {
  const title = TITLE[h.kind];
  const there = h.kind === "back" ? "an easy pair at the back" : h.kind === "joined" ? "a joined pair" : "a clearly easier pair";
  return {
    title,
    line: `${title.slice(0, -1)}, ${h.passed} times in ${h.n}.`,
    counts: `${h.n} times ${there} was there with both pieces on top, and ${h.passed} times you took another one. Each time the F2L gets about ${Math.max(1, Math.round(h.turns))} turns longer.${h.wait ? " You also stop longer before those pairs." : h.after ? " You also stop longer before the pair that follows." : ""}`,
  };
}
