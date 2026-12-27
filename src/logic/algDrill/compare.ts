/**
 * Is another algorithm faster for this user? Theirs and another one in turn,
 * five each without a mistake, averages compared, and again on another day
 * (docs/coach/06, recommendation 10). A new one is slow at first, so one day
 * alone decides nothing.
 *
 * The answer is for the user's own choice. What the site recommends does not
 * change by it: how fast somebody turns is no property of the algorithm.
 *
 * Pure. The tries are ordinary tries of each algorithm (`versus`, `at`).
 */

import { formatAlg, simplify, toFaceTurns } from "@wodzik/cubecore/core";
import type { AlgorithmAttempt, AlgorithmVariant } from "../../types/algorithm";
import { dayOf } from "../coach/goal";
import { algEffort } from "../crossCoach/algEffort";
import { mean, sd, tTail } from "../coach/stats";

/** Tries without a mistake in one round, both together. */
export const ROUND = 10;
/** Of each, the newest that count: two rounds, so a first bad day drops out. */
const RECENT = 10;
/** A rule of thumb: before that, the clock measures that it is new. */
export const KNOWN_AFTER = 20;

/** Whose turn it is after so many without a mistake: mine, other, other, mine … so neither is always the warmer one. Null: the round is over. */
export const whoseTurn = (clean: number): "mine" | "other" | null => (clean >= ROUND ? null : clean % 4 === 0 || clean % 4 === 3 ? "mine" : "other");

export interface Side {
  ms: number;
  tries: number;
  /** With a mistake, since the oldest that counts. */
  wrong: number;
}
export interface Verdict {
  mine: Side;
  other: Side;
  /** `day`: only one so far. */
  state: "day" | "mine" | "other" | "same";
  /** How much longer mine takes. */
  diffMs: number;
}

/** The average without the fastest and the slowest fifth, as in a cubing average, and what is known of it (Yuen: the ends count as the next ones). One stumble does not decide. */
function middle(xs: readonly number[]) {
  const sorted = [...xs].sort((a, b) => a - b);
  const cut = Math.floor(sorted.length / 5);
  const kept = sorted.slice(cut, sorted.length - cut);
  const pulled = sorted.map((x) => Math.min(Math.max(x, kept[0]), kept.at(-1)!));
  return { ms: mean(kept), v: ((xs.length - 1) * sd(pulled) ** 2) / (kept.length * (kept.length - 1)), df: kept.length - 1 };
}
/**
 * The chance of a difference this large when there is none. Not the stricter
 * rule for what is read every evening (coach/stats, `clearly`): this is asked
 * once, after a round. With that rule 0.2 s were seen in 37 of 100 instead of
 * 68 (ten tries each, spread 0.15 s), false ones 1 instead of 5.
 */
function chance(a: ReturnType<typeof middle>, b: ReturnType<typeof middle>): number {
  const v = a.v + b.v;
  if (!v) return a.ms === b.ms ? 1 : 0;
  return Math.min(1, 2 * tTail(Math.abs(a.ms - b.ms) / Math.sqrt(v), v ** 2 / (a.v ** 2 / a.df + b.v ** 2 / b.df)));
}

type Tried = Pick<AlgorithmVariant, "id" | "times">;
const against = (v: Tried, id: string): AlgorithmAttempt[] => v.times.filter((t) => t.versus === id && t.at !== undefined);

/** Null: not compared, or not a whole round. */
export function verdictOf(mine: Tried, other: Tried): Verdict | null {
  const read = (v: Tried, id: string) => {
    const all = against(v, id);
    const clean = all.filter((t) => !t.hadErrors).slice(-RECENT);
    return { clean, wrong: clean.length ? all.filter((t) => t.hadErrors && t.at! >= clean[0].at!).length : 0 };
  };
  const [a, b] = [read(mine, other.id), read(other, mine.id)];
  if (Math.min(a.clean.length, b.clean.length) < ROUND / 2) return null;
  const [am, bm] = [a, b].map((x) => middle(x.clean.map((t) => t.time * 1000)));
  const side = (x: typeof a, m: typeof am): Side => ({ ms: m.ms, tries: x.clean.length, wrong: x.wrong });
  const days = Math.min(...[a, b].map((x) => new Set(x.clean.map((t) => dayOf(t.at!))).size));
  const diffMs = am.ms - bm.ms;
  return { mine: side(a, am), other: side(b, bm), diffMs, state: days < 2 ? "day" : chance(am, bm) >= 0.05 ? "same" : diffMs > 0 ? "other" : "mine" };
}

/** The ones to choose from: compared before, then the best known, then the easiest to turn. The lists hold things nobody would turn, some of them in front. The own turns written another way are no other algorithm. */
export function othersOf<V extends Tried & Pick<AlgorithmVariant, "alg">>(variants: readonly V[], mine: string): V[] {
  const rank = (v: V) => (against(v, mine).length ? 1e6 : 0) + v.times.length;
  const effort = new Map(variants.map((v) => [v, algEffort(v.alg)]));
  const turns = (alg: string) => formatAlg(simplify(toFaceTurns(alg).moves));
  const own = variants.find((v) => v.id === mine);
  const same = own && turns(own.alg);
  return variants.filter((v) => v.id !== mine && turns(v.alg) !== same).sort((a, b) => rank(b) - rank(a) || effort.get(a)! - effort.get(b)!);
}
