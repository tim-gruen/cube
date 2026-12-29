/**
 * Which algorithms cost this user most: turned slowly for how easy they are,
 * seen late, or going wrong, over all their solves.
 *
 * `executionsOf` (read.ts) takes some milliseconds a solve and never changes:
 * a page calls it solve by solve and keeps the answer. `reportOf` puts them
 * together. `algReport` is both in one go.
 *
 * What is claimed and how surely:
 * - "over": the time against `fair` (fair.ts), as a logarithm, so that twice
 *   as slow and twice as fast weigh the same; pulled in (chance.ts).
 * - Late seeing: against the usual time to see an OLL (a PLL), with as many
 *   turns of the top before it.
 * - Failures: against the user's own usual rate, corrected for the number of cases.
 * - Lost a solve: all three × how often the case comes up in theory. A case
 *   seen six times in a hundred solves by luck costs no more for it.
 *
 * Pure.
 */

import { F2L_CASES } from "@wodzik/cubecore/cfop";
import { caseInfo } from "../coach/cases";
import { mean } from "../coach/stats";
import { LEVEL_PARTS, type Level } from "../insights/levels";
import { variants } from "../insights/algCompare";
import type { StageBoundary } from "../stageDetection/types";
import { falseShare, pullIn, pullRates } from "./chance";
import { type Fit, type Point, effortOfTokens, fairOf, fitPace, turnsOf } from "./fair";
import { type Followed, type Written, bareTokens, follow, joined, writtenAs } from "./follow";
import { type ReportRecord, executionsOf, turnedBy } from "./read";
import { type AlgReportRow, type Confidence, type Execution, type Fault, type FaultKind, IN_ALGORITHM, type ReportKind, type Stop } from "./types";

export interface ReportOptions {
  /** The average to get to. */
  level?: Level;
  /** F2L cases slot by slot (as held; pairs of which that is not known are left out) instead of all four together. */
  slots?: boolean;
}

/** Off by more than this (a logarithm: about half as long again) is a bad day, not a pace. */
const MOST_OFF = 0.45;
/** One disaster may cost no more than this in an average. */
const MOST_FAULT_MS = 4000;
/** Standing still this much longer than usual there. */
const STOPPED_MS = 500;
/** A turn is slow from this many times and this much over such a turn's usual time, in this share of at least so many executions. */
const STOP_TIMES = 1.6;
const STOP_OVER_MS = 90;
const STOP_SHARE = 0.6;
const STOP_LEAST = 4;
/** Limits of what is said: how much slower, and how many false claims among them. */
const CLEAR_OVER = 0.05;
const CLEAR_LEAST = 5;
const CLEAR_FALSE = 0.1;
const LIKELY_P = 0.05;

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0;
}
const quartiles = (xs: readonly number[]): [number, number] => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (q: number) => s[Math.round((s.length - 1) * q)];
  return [Math.round(at(0.25)), Math.round(at(0.75))];
};
const clamp = (x: number, most: number) => Math.max(-most, Math.min(most, x));

interface Group {
  kind: ReportKind;
  name: string;
  slot: AlgReportRow["slot"];
  all: Execution[];
  /** The algorithm it is mostly done with, and its executions that can be laid over it. */
  written: Written | null;
  followed: { x: Execution; f: Followed; stopped: boolean }[];
  /** Ms of each execution in one go, without a stop. */
  times: { ms: number; turns: number; effort: number }[];
}

const effortAsHeld = (x: Execution): number => {
  const turns = joined(x.turns.map((t) => t.move));
  const from = (y: number) => effortOfTokens(turnedBy(turns, (4 - y) % 4));
  return x.side !== null ? from(x.side) : Math.min(...[0, 1, 2, 3].map(from));
};

function groupsOf(xs: readonly Execution[], slots: boolean): Group[] {
  const by = new Map<string, Execution[]>();
  for (const x of xs) {
    if (slots && x.kind === "f2l" && !x.slot) continue;
    const id = `${x.kind}|${x.name}|${slots ? (x.slot ?? "") : ""}`;
    by.get(id)?.push(x) ?? by.set(id, [x]);
  }
  return [...by.values()].map((all): Group => {
    const { kind, name, slot } = all[0];
    const own = new Map<string, Execution[]>();
    for (const x of all) if (!x.faults.some((f) => f.kind === "wrongAlg" || f.kind === "wrongSide" || f.kind === "twoSteps" || f.kind === "broke")) own.get(x.key)?.push(x) ?? own.set(x.key, [x]);
    const most = [...own.values()].sort((a, b) => b.length - a.length)[0];
    const written = most ? writtenAs(kind, name, most) : null;
    const g: Group = { kind, name, slot: slots && kind === "f2l" ? slot : null, all, written, followed: [], times: [] };
    if (kind === "f2l") {
      // hardly two pairs are turned alike: each is measured by its own turns
      g.times = all.filter((x) => x.whole && x.turns.length > 2).map((x) => ({ ms: x.turnMs, turns: joined(x.turns.map((t) => t.move)).length, effort: effortAsHeld(x) }));
      return g;
    }
    if (written && most) g.followed = most.flatMap((x) => ((f) => (f ? [{ x, f, stopped: false }] : []))(follow(x, written)));
    return g;
  });
}

// ─── turn by turn ───

const sideKind = (t: string) => ("MSE".includes(t[0]) ? "slice" : /[RLrl]/.test(t[0]) ? "R" : t[0].toUpperCase()) + (t.includes("2") ? "2" : "");
/** The time to each written turn; null: before the first one, a rotation, or a turn with something undone before it. */
const gapsOf = (tokens: readonly string[], f: Followed): (number | null)[] => {
  const first = tokens.findIndex((t) => !/^[xyz]/.test(t));
  return tokens.map((t, i) => (i <= first || /^[xyz]/.test(t) || f.slips.includes(i) ? null : f.done[i] - (f.done[i - 1] ?? 0)));
};

/** What each kind of turn usually takes in the user's algorithms. */
function usualTurns(groups: readonly Group[]): (token: string) => number {
  const by = new Map<string, number[]>();
  for (const g of groups)
    for (const { f } of g.followed)
      gapsOf(g.written!.tokens, f).forEach((ms, i) => {
        if (ms === null) return;
        const k = sideKind(g.written!.tokens[i]);
        by.get(k)?.push(ms) ?? by.set(k, [ms]);
      });
  const all = median([...by].filter(([k]) => !k.endsWith("2")).flatMap(([, v]) => v)) || 100;
  const usual = new Map([...by].map(([k, v]) => [k, (median(v) * v.length + all * (k.endsWith("2") ? 1.4 : 1) * 10) / (v.length + 10)]));
  return (t) => usual.get(sideKind(t)) ?? all;
}

/** Marks the executions in which the hands stood still once, as a fault of theirs. */
function findStops(g: Group, usual: (t: string) => number): Map<Execution, Fault> {
  const out = new Map<Execution, Fault>();
  if (!g.written) return out;
  const { tokens } = g.written;
  const gaps = g.followed.map(({ f }) => gapsOf(tokens, f));
  g.followed.forEach((e, k) => {
    let worst: Fault | null = null;
    gaps[k].forEach((ms, i) => {
      if (ms === null) return;
      const others = gaps.flatMap((x, j) => (j === k || x[i] === null ? [] : [x[i]!]));
      const over = ms - (others.length >= 3 ? Math.max(median(others), usual(tokens[i])) : usual(tokens[i]));
      if (over < STOPPED_MS || over <= (worst?.ms ?? 0)) return;
      const at = e.x.from + e.x.turns.findIndex((t) => t.at - e.x.turns[0].at >= e.f.done[i]);
      worst = { kind: "stopped", ms: Math.round(over), from: at, to: at, token: i };
    });
    if (worst) {
      e.stopped = true;
      out.set(e.x, worst);
    }
  });
  return out;
}

/** The turn that is slow in most executions, against such a turn at the speed of that execution. */
function slowTurn(g: Group, usual: (t: string) => number): Stop | null {
  const runs = g.followed.filter((e) => e.x.whole);
  if (!g.written || runs.length < STOP_LEAST) return null;
  const { tokens } = g.written;
  const over = runs.map(({ f }) => {
    const gaps = gapsOf(tokens, f);
    const pace = median(gaps.flatMap((ms, i) => (ms === null ? [] : [ms / usual(tokens[i])])));
    return gaps.map((ms, i) => (ms === null ? null : { ms, due: usual(tokens[i]) * Math.max(0.6, pace) }));
  });
  let best: (Stop & { lost: number }) | null = null;
  tokens.forEach((move, i) => {
    const seen = over.flatMap((r) => r[i] ?? []);
    const slow = seen.filter((x) => x.ms >= x.due * STOP_TIMES && x.ms >= x.due + STOP_OVER_MS);
    if (seen.length < STOP_LEAST || slow.length < seen.length * STOP_SHARE) return;
    const ms = Math.round(median(seen.map((x) => x.ms)));
    const usualMs = Math.round(median(seen.map((x) => x.due)));
    if (best && best.lost >= ms - usualMs) return;
    best = { token: i, move, around: tokens.slice(Math.max(0, i - 2), i + 3).join(" "), ms, usualMs, times: slow.length, of: seen.length, lost: ms - usualMs };
  });
  if (!best) return null;
  const { lost: _, ...stop } = best as Stop & { lost: number };
  return stop;
}

// ─── the rows ───

const listedTokens = new WeakMap<object, string[][]>();
/** Every listed algorithm of a case without a turn of the whole cube in the middle. */
function choices(kind: ReportKind, name: string): string[][] {
  if (kind === "f2l") return Object.values(F2L_CASES.find((c) => c.id === name)?.algs ?? {}).map((a) => bareTokens(a));
  const vs = variants(kind, name);
  let hit = listedTokens.get(vs);
  if (!hit) listedTokens.set(vs, (hit = vs.map((v) => bareTokens(v.alg)).filter((ts) => ts.length && !ts.slice(1).some((t) => /^[xyz]/.test(t)))));
  return hit;
}

/** A pace of the goal's last layer against the own: 1 where the own is no slower. */
function goalShare(groups: readonly Group[], level: Level): number {
  const now = (kind: "oll" | "pll") => mean(groups.filter((g) => g.kind === kind).flatMap((g) => g.times.map((t) => t.ms)));
  const [oll, pll] = [now("oll"), now("pll")];
  const goal = LEVEL_PARTS[level];
  return oll && pll ? Math.min(1, (goal.ollExec + goal.pllExec) / (oll + pll)) : 1;
}

export function reportOf(executions: readonly Execution[], { level = 12, slots = false }: ReportOptions = {}): AlgReportRow[] {
  const groups = groupsOf(executions, slots);
  const solves = new Set(executions.map((x) => x.solve)).size;
  const usual = usualTurns(groups.filter((g) => g.kind !== "f2l"));
  const stops = groups.map((g) => findStops(g, usual));
  for (const g of groups) if (g.written && g.kind !== "f2l") {
    const one = { turns: turnsOf(g.written.tokens), effort: effortOfTokens(g.written.tokens) };
    g.times = g.followed.filter((e) => e.x.whole && !e.stopped).map((e) => ({ ms: e.x.turnMs, ...one }));
  }

  // ─ what each may take, by all the others
  const last = (g: Group) => g.kind !== "f2l";
  const points = groups.map((g, i): Point | null =>
    g.times.length ? { id: String(i), ms: median(g.times.map((t) => t.ms)), turns: mean(g.times.map((t) => t.turns)), effort: mean(g.times.map((t) => t.effort)), weight: g.times.length } : null
  );
  const fitFor = (i: number): Fit | null => fitPace(points.filter((p, k): p is Point => !!p && k !== i && last(groups[k]) === last(groups[i])));
  const fits = groups.map((_, i) => fitFor(i));
  const fair = (i: number, x: Pick<Point, "turns" | "effort">) => (fits[i] ? Math.max(100, fairOf(fits[i]!, x)) : null);
  const off = groups.map((g, i) => g.times.map((t) => (fits[i] ? clamp(Math.log(t.ms / fair(i, t)!), MOST_OFF) : 0)));
  // the last layer's algorithms and the pairs scatter in their own ways
  const pulled = byKind(groups, off, (g) => (last(g) ? "ll" : "f2l"), pullIn);

  // ─ seeing it
  const looks = groups.map((g) => g.all.filter((x) => !x.faults.some((f) => f.kind === "auf")));
  const usualLook = new Map<string, number>();
  const lookKey = (x: Execution) => `${x.kind}${Math.min(2, x.top)}`;
  for (const x of looks.flat()) if (!usualLook.has(lookKey(x))) usualLook.set(lookKey(x), median(looks.flat().filter((y) => lookKey(y) === lookKey(x)).map((y) => y.seeMs)));
  const lateBy = groups.map((_, i) => looks[i].map((x) => clamp(Math.log(Math.max(50, x.seeMs) / Math.max(50, usualLook.get(lookKey(x))!)), 1)));
  const late = byKind(groups, lateBy, (g) => g.kind, pullIn);

  // ─ what goes wrong
  const faultsOf = groups.map((g, i) =>
    g.all.map((x): Fault[] => {
      const knows = g.all.some((y) => y.whole);
      const w = g.written && g.followed.find((e) => e.x === x);
      const list = x.faults.map((f): Fault => {
        if (f.kind === "twoSteps") {
          const one = pointOf(g) ?? null;
          const ms = Math.max(0, f.ms - (one ? (fair(i, one) ?? 0) : 0));
          return { ...f, kind: knows ? "wrongAlg" : "twoSteps", ms };
        }
        const k = x.undone.findIndex((u) => x.from + u.from === f.from);
        return w && k >= 0 && f.kind !== "auf" && f.kind !== "lastTurn" ? { ...f, token: w.f.slips[k] } : f;
      });
      const stop = stops[i].get(x);
      return stop ? [...list, stop] : list;
    })
  );
  const failed = groups.map((_, i) => faultsOf[i].filter((fs) => fs.some((f) => IN_ALGORITHM.has(f.kind))).length);
  const rates = byKind(groups, groups.map((g, i) => ({ k: failed[i], n: g.all.length })), (g) => (last(g) ? "ll" : "f2l"), pullRates);
  const falsely = byKind(groups, rates.map((r) => r.p), (g) => (last(g) ? "ll" : "f2l"), falseShare);
  const faultMs = groups.map((_, i) => faultsOf[i].map((fs) => Math.min(MOST_FAULT_MS, fs.reduce((a, f) => a + f.ms, 0))));
  const usualFault = (kind: ReportKind) => mean(groups.flatMap((g, i) => (g.kind === kind ? faultMs[i] : [])));
  const FAULT_PULL = 6;

  const share = goalShare(groups, level);
  return groups
    .map((g, i): AlgReportRow => {
      const n = g.all.length;
      const chance = g.kind === "f2l" ? n / Math.max(1, solves) : (caseInfo(g.kind, g.name)?.chance ?? n / Math.max(1, solves));
      const tokens = g.written?.tokens ?? [];
      const p = points[i];
      const fairMs = p && fair(i, p);
      const pull = pulled[i];
      const over = Math.exp(pull.value) - 1;
      const range: [number, number] = [Math.exp(pull.lo) - 1, Math.exp(pull.hi) - 1];
      const sure: Confidence = range[0] > CLEAR_OVER && g.times.length >= CLEAR_LEAST ? "clear" : range[0] > 0 && g.times.length > 1 ? "likely" : "unsure";
      const look = late[i];
      const seeUsual = median(looks[i].map((x) => usualLook.get(lookKey(x))!));
      const seeOverMs = Math.round((Math.exp(look.value) - 1) * seeUsual);
      const seeConfidence: Confidence = look.lo > CLEAR_OVER && looks[i].length >= CLEAR_LEAST ? "clear" : look.lo > 0 && looks[i].length > 1 ? "likely" : "unsure";
      const failureConfidence: Confidence = failed[i] > 1 && falsely[i] <= CLEAR_FALSE ? "clear" : failed[i] > 1 && rates[i].p <= LIKELY_P ? "likely" : "unsure";
      const kinds: AlgReportRow["failureKinds"] = {};
      for (const f of faultsOf[i].flat()) kinds[f.kind] = (kinds[f.kind] ?? 0) + 1;
      const loss = {
        turning: Math.round(chance * Math.max(0, over) * (fairMs ?? 0)),
        seeing: Math.round(chance * Math.max(0, seeOverMs)),
        faults: Math.round((chance * (faultMs[i].reduce((a, x) => a + x, 0) + FAULT_PULL * usualFault(g.kind))) / (n + FAULT_PULL)),
      };
      const largest = Math.max(loss.turning, loss.seeing, loss.faults);
      const medianMs = p && Math.round(p.ms);
      return {
        kind: g.kind,
        name: g.name,
        slot: g.slot,
        alg: tokens.join(" "),
        tokens,
        listed: g.written?.listed ?? false,
        n,
        timed: g.times.length,
        chance,
        pace: p && fairMs !== null && medianMs !== null ? { medianMs, spreadMs: quartiles(g.times.map((t) => t.ms)), tps: Math.round(((p.turns - 1) / p.ms) * 10_000) / 10, fairMs: Math.round(fairMs), goalMs: Math.round(fairMs * share), over, overRange: range, confidence: sure } : null,
        medianMs,
        fairMs: fairMs === null ? null : Math.round(fairMs),
        seeMs: Math.round(median(looks[i].map((x) => x.seeMs))),
        seeOverMs,
        seeConfidence,
        failures: failed[i],
        failureKinds: kinds,
        failureRate: rates[i].value,
        failureRange: [rates[i].lo, rates[i].hi],
        failureConfidence,
        slipAt: slipAt(faultsOf[i].flat(), tokens),
        stop: slowTurn(g, usual),
        lossPerSolveMs: loss.turning + loss.seeing + loss.faults,
        loss,
        confidence: largest === loss.turning ? sure : largest === loss.seeing ? seeConfidence : failureConfidence,
        solves: [...g.all].sort((a, b) => b.turnMs + b.seeMs - a.turnMs - a.seeMs).map((x) => x.solve),
      };
    })
    .sort((a, b) => b.lossPerSolveMs - a.lossPerSolveMs);
}

/** `make` over the values of each kind apart, back in the order of the groups. */
function byKind<T, R>(groups: readonly Group[], values: readonly T[], kindOf: (g: Group) => string, make: (values: T[]) => R[]): R[] {
  const out = new Array<R>(groups.length);
  for (const k of new Set(groups.map(kindOf))) {
    const at = groups.flatMap((g, i) => (kindOf(g) === k ? [i] : []));
    make(at.map((i) => values[i])).forEach((r, j) => (out[at[j]] = r));
  }
  return out;
}

/** The algorithm the case would be done with: the own one, else the first in the list. */
function pointOf(g: Group): Pick<Point, "turns" | "effort"> | undefined {
  const tokens = g.written?.tokens ?? choices(g.kind, g.name)[0];
  return tokens && { turns: turnsOf(tokens), effort: effortOfTokens(tokens) };
}

function slipAt(faults: readonly Fault[], tokens: readonly string[]): AlgReportRow["slipAt"] {
  const slips = faults.filter((f) => IN_ALGORITHM.has(f.kind) && f.token !== undefined);
  const by = new Map<number, number>();
  for (const f of slips) by.set(f.token!, (by.get(f.token!) ?? 0) + 1);
  const [token, times] = [...by].sort((a, b) => b[1] - a[1])[0] ?? [];
  return token !== undefined && times! >= 2 && times! * 2 >= slips.length && tokens[token] ? { token, move: tokens[token], times: times! } : null;
}

/**
 * The rows, the most costly first. `solves`: read as they were held
 * (services/solveTracks heldSolve). `boundaries`: healed stages for old records.
 */
export function algReport(solves: readonly ReportRecord[], options?: ReportOptions & { boundaries?: (s: ReportRecord) => readonly StageBoundary[] }): AlgReportRow[] {
  return reportOf(solves.flatMap((s) => executionsOf(s, options?.boundaries?.(s))), options);
}

export type { AlgReportRow, Confidence, Execution, Fault, FaultKind };
