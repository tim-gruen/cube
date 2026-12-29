/**
 * The small-sample arithmetic of the coach: means with their error, t-tests
 * that ask "is it MORE than this much?" (never "is it not zero?" — a real
 * but useless 30 ms is no finding), and Holm's correction for asking many
 * questions of the same solves.
 *
 * Pure.
 */

export const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
export function sd(xs: readonly number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

function lnGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let s = 1.000000000190015;
  for (const k of c) s += k / ++y;
  return -t + Math.log((2.5066282746310005 * s) / x);
}
/** Regularised incomplete beta (continued fraction). */
export function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x > (a + 1) / (a + b + 2)) return 1 - betaInc(1 - x, b, a);
  let c = 1;
  let d = 1 / (1 - ((a + b) * x) / (a + 1) || 1e-30);
  let h = d;
  for (let m = 1; m < 200; m++) {
    const m2 = 2 * m;
    let k = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 / (1 + k * d || 1e-30);
    c = 1 + k / c || 1e-30;
    h *= d * c;
    k = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 / (1 + k * d || 1e-30);
    c = 1 + k / c || 1e-30;
    const step = d * c;
    h *= step;
    if (Math.abs(step - 1) < 1e-9) break;
  }
  return (front * h) / a;
}
/** P(T > t) for Student's t with `df` degrees of freedom. */
export function tTail(t: number, df: number): number {
  if (df <= 0 || Number.isNaN(t)) return 1;
  if (!Number.isFinite(t)) return t > 0 ? 0 : 1;
  const p = 0.5 * betaInc(df / (df + t * t), df / 2, 0.5);
  return t >= 0 ? p : 1 - p;
}
/** The t that leaves 2.5 % above it. */
export function t975(df: number): number {
  let lo = 0;
  let hi = 200;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (tTail(m, df) > 0.025) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** p that the mean is over `floor` only by luck. */
export function pAbove(xs: readonly number[], floor: number): number {
  if (xs.length < 3) return 1;
  const se = sd(xs) / Math.sqrt(xs.length);
  if (se === 0) return mean(xs) > floor ? 0 : 1;
  return tTail((mean(xs) - floor) / se, xs.length - 1);
}

export interface Change {
  /** mean(b) − mean(a) */
  diff: number;
  /** 95 % interval of it. */
  lo: number;
  hi: number;
  /** Two-sided. */
  p: number;
}
/** How far b is from a (Welch). Null: fewer than 3 on a side. */
export function change(a: readonly number[], b: readonly number[]): Change | null {
  if (a.length < 3 || b.length < 3) return null;
  const va = sd(a) ** 2 / a.length;
  const vb = sd(b) ** 2 / b.length;
  const diff = mean(b) - mean(a);
  const se = Math.sqrt(va + vb);
  if (se === 0) return { diff, lo: diff, hi: diff, p: diff === 0 ? 1 : 0 };
  const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1));
  const w = t975(df) * se;
  return { diff, lo: diff - w, hi: diff + w, p: Math.min(1, 2 * tTail(Math.abs(diff) / se, df)) };
}

export interface Compared {
  /** Means, without the outliers. */
  before: number;
  after: number;
  /** Null: too few on a side. */
  change: Change | null;
}
/**
 * The one comparison of solves before with solves since, read again every
 * evening (coach/review). Outliers are cut at the SAME limits on both sides:
 * each side at its own, a few dozen solves with two disasters among them lost
 * both, while a hundred kept some, and "better" came out of nothing.
 */
export function compare(before: readonly number[], after: readonly number[]): Compared {
  const all = winsor([...before, ...after]);
  const [a, b] = [all.slice(0, before.length), all.slice(before.length)];
  return { before: mean(a), after: mean(b), change: change(a, b) };
}
/**
 * Whether it may be said. Somebody who reads it for four weeks hears a false
 * one far more often than the p of a single look says. With this, 7 to 8 of
 * 100 made-up people who do not change hear one about their exercise in 28
 * evenings; judging only at certain numbers of solves was no better at the
 * same calm (docs/coach/07-simulated-learners.md, "Read every evening").
 * "whole": the time of whole solves. A good or bad day moves all of an
 * evening's at once, so it has to be surer still.
 */
const SAID = { part: 0.01, whole: 0.001 };
export const clearly = (c: Pick<Change, "p" | "diff"> | null, of: keyof typeof SAID = "part"): "better" | "worse" | null => (!c || c.p >= SAID[of] ? null : c.diff < 0 ? "better" : "worse");

/** Holm's step-down correction: each p as if it had been the only question asked. */
export function holm(ps: readonly number[]): number[] {
  const order = ps.map((p, i) => [p, i] as const).sort((x, y) => x[0] - y[0]);
  const out = Array<number>(ps.length).fill(1);
  let worst = 0;
  order.forEach(([p, i], k) => {
    worst = Math.max(worst, Math.min(1, p * (ps.length - k)));
    out[i] = worst;
  });
  return out;
}

/** P(at least k of n) when each has chance q. */
export function binomialTail(k: number, n: number, q: number): number {
  let p = 0;
  let c = (1 - q) ** n;
  for (let i = 0; i <= n; i++) {
    if (i >= k) p += c;
    c *= ((n - i) / (i + 1)) * (q / (1 - q));
  }
  return Math.min(1, p);
}

/** Everything over the q-quantile set to it (and under 1 − q): one disaster is not a habit. */
export function winsor(xs: readonly number[], q = 0.95): number[] {
  if (xs.length < 5) return [...xs];
  const s = [...xs].sort((a, b) => a - b);
  const hi = s[Math.floor((s.length - 1) * q)];
  const lo = s[Math.ceil((s.length - 1) * (1 - q))];
  return xs.map((x) => Math.min(hi, Math.max(lo, x)));
}

/** A cuber's average of n: the fastest and slowest 5 % (at least one) left out, the rest's mean. The items kept, too. */
export function trimmed<T>(items: readonly T[], value: (x: T) => number): { average: number; kept: T[] } {
  const s = [...items].sort((a, b) => value(a) - value(b));
  const cut = s.length >= 5 ? Math.ceil(s.length * 0.05) : 0;
  const kept = s.slice(cut, s.length - cut);
  return { average: mean(kept.map(value)), kept };
}
