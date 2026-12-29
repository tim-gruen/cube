/**
 * The small numbers of the report. Most cases were seen a handful of times and
 * there are nearly a hundred of them, so some look bad by chance alone. Every
 * case is therefore pulled towards what is usual for this user, the more the
 * fewer times it was seen (empirical Bayes: how far is worked out from all
 * cases), and a claim that one is worse than the others is corrected for how
 * many were asked (Benjamini-Hochberg).
 *
 * Pure.
 */

import { betaInc, mean } from "../coach/stats";

/** 90 % of a normal distribution. */
const Z90 = 1.645;
/** With this many times seen the pace of one case may not be judged by its own spread alone. */
export interface Pulled {
  value: number;
  lo: number;
  hi: number;
}

/** Values of many groups around 0, each pulled in by its own number and the common spread. */
export function pullIn(groups: readonly (readonly number[])[]): Pulled[] {
  const seen = groups.filter((g) => g.length);
  const free = seen.reduce((n, g) => n + g.length - 1, 0);
  const within = free > 0 ? seen.reduce((s, g) => s + g.reduce((a, x) => a + (x - mean(g)) ** 2, 0), 0) / free : 0.02;
  // how much the cases really differ: what their means scatter beyond chance
  const scatter = seen.length > 1 ? mean(seen.map((g) => mean(g) ** 2 - within / g.length)) : 0;
  const between = Math.max(scatter, within / 50, 1e-6);
  return groups.map((g) => {
    if (!g.length) return { value: 0, lo: -Z90 * Math.sqrt(between), hi: Z90 * Math.sqrt(between) };
    const keep = between / (between + within / g.length);
    const value = keep * mean(g);
    const half = Z90 * Math.sqrt(keep * (within / g.length));
    return { value, lo: value - half, hi: value + half };
  });
}

/** The x below which a share `p` of a beta distribution lies. */
function betaAt(p: number, a: number, b: number): number {
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (betaInc(m, a, b) < p) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

export interface Rate extends Pulled {
  /** Chance alone gives so many failures or more, at the usual rate of the other cases. */
  p: number;
}
/** `k` of `n` went wrong, for each case. */
export function pullRates(cases: readonly { k: number; n: number }[]): Rate[] {
  const n = cases.reduce((a, c) => a + c.n, 0);
  const k = cases.reduce((a, c) => a + c.k, 0);
  const usual = (k + 0.5) / (n + 1);
  // the strength of the pull, from how much more the rates scatter than chance does
  const expected = cases.reduce((a, c) => a + c.n * usual * (1 - usual), 0);
  const scatter = cases.reduce((a, c) => a + (c.k - c.n * usual) ** 2, 0);
  const pairs = cases.reduce((a, c) => a + c.n * (c.n - 1) * usual * (1 - usual), 0);
  const share = pairs > 0 ? Math.min(0.5, Math.max(0.01, (scatter - expected) / pairs)) : 0.05;
  const strength = Math.min(40, 1 / share - 1);
  return cases.map((c) => {
    const [a, b] = [usual * strength + c.k, (1 - usual) * strength + c.n - c.k];
    const others = (k - c.k + 0.5) / (n - c.n + 1);
    return { value: a / (a + b), lo: betaAt(0.05, a, b), hi: betaAt(0.95, a, b), p: c.k === 0 ? 1 : betaInc(others, c.k, c.n - c.k + 1) };
  });
}

/** For each p the share of false claims among it and all smaller ones (Benjamini-Hochberg). */
export function falseShare(ps: readonly number[]): number[] {
  const order = ps.map((p, i) => ({ p, i })).sort((a, b) => b.p - a.p);
  const out = new Array<number>(ps.length).fill(1);
  let least = 1;
  order.forEach(({ p, i }, k) => {
    least = Math.min(least, (p * ps.length) / (ps.length - k));
    out[i] = least;
  });
  return out;
}
