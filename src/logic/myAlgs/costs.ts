/**
 * What each case costs the user, as "My algorithms" says it: the report of
 * logic/algReport with the parts nobody could believe left out.
 *
 * A part (turned slowly, going wrong, seen late) counts as known when the
 * report calls it likely or clear AND the case came up FEW times: with two or
 * three it may be right, but it is no news to act on. `known` is what those
 * parts cost a solve, and the order is by it; behind them, by the whole
 * estimate, come the cases with nothing certain.
 *
 * Pure, but takes about a second for all: services/myAlgs has it done in a worker.
 */

import { formatAlg, toFaceTurns } from "@wodzik/cubecore/core";
import { bareTokens } from "../algReport/follow";
import { turnedBy } from "../algReport/read";
import { reportOf } from "../algReport/report";
import { type AlgReportRow, type Execution, IN_ALGORITHM, type ReportKind } from "../algReport/types";
import { isRotation, tokensOf } from "../algDrill/turns";
import { reduceGroups, variants } from "../insights/algCompare";
import { keyOfAlg } from "./turns";

/** Seen less often than this nothing is said about it. */
export const FEW = 4;

/** A written turn of an algorithm. */
export interface Place {
  alg: string;
  /** Index in its tokens (algDrill/turns `tokensOf`). */
  token: number;
}
export interface AlgCost {
  kind: ReportKind;
  name: string;
  /** OLL, PLL: the algorithm the time is of (turns.ts); null: a pair, or never turned to its end. */
  key: string | null;
  /** Times the case came up, times it was timed in one go, times it went wrong. */
  n: number;
  timed: number;
  failures: number;
  /** First turn → last turn: the user's median, and what is fair for how hard the turns are. */
  usualMs: number | null;
  fairMs: number | null;
  slow: boolean;
  failing: boolean;
  late: boolean;
  /** Seen this much later than usual. */
  lateMs: number;
  /** Ms a solve: the known parts, and all of the estimate. */
  known: number;
  loss: number;
  /** The largest known part. */
  most: "slow" | "failing" | "late" | null;
  /** Mostly turns made and taken back. */
  undone?: true;
  /** The turn it goes wrong at, and the one the hands stop before. */
  wrongAt?: Place;
  stopAt?: Place;
}

/** Id of a case, the same as a last layer's in learn.ts. A pair: all its slots together. */
export const costId = (c: Pick<AlgCost, "kind" | "name">): string => `${c.kind}|${c.name}`;

export function costsOf(runs: readonly Execution[]): AlgCost[] {
  const by = new Map<string, Execution[]>();
  for (const x of runs) by.set(costId(x), [...(by.get(costId(x)) ?? []), x]);
  return reportOf(runs)
    .filter((r) => r.kind !== "f2l" || /^F2L \d+$/.test(r.name))
    .map((r): AlgCost => {
      const slow = !!r.pace && r.pace.confidence !== "unsure" && r.timed >= FEW;
      const failing = r.failureConfidence !== "unsure" && r.n >= FEW;
      const late = r.seeConfidence !== "unsure" && r.n >= FEW;
      const parts = { slow: slow ? r.loss.turning : 0, failing: failing ? r.loss.faults : 0, late: late ? r.loss.seeing : 0 };
      const [most, ms] = (Object.entries(parts) as [keyof typeof parts, number][]).reduce((a, b) => (b[1] > a[1] ? b : a));
      const wrongAt = failing ? placeOfMistake(r, by.get(costId(r)) ?? []) : undefined;
      return {
        kind: r.kind,
        name: r.name,
        key: r.kind !== "f2l" && r.alg ? keyOfAlg(r.alg) : null,
        n: r.n,
        timed: r.timed,
        failures: r.failures,
        usualMs: r.medianMs,
        fairMs: r.fairMs,
        slow,
        failing,
        late,
        lateMs: r.seeOverMs,
        known: parts.slow + parts.failing + parts.late,
        loss: r.lossPerSolveMs,
        most: ms > 0 ? most : null,
        ...(wrongAt && { wrongAt }),
        ...(failing && (r.failureKinds.undone ?? 0) * 2 > r.failures && { undone: true as const }),
        ...(r.stop && r.alg && { stopAt: { alg: r.alg, token: r.stop.token } }),
      };
    })
    .sort((a, b) => b.known - a.known || b.loss - a.loss || (costId(a) < costId(b) ? -1 : 1));
}

/** Slips have their turn in the report. Where another algorithm was turned instead, it is the first turn that is not the right one's. */
function placeOfMistake(r: AlgReportRow, xs: readonly Execution[]): Place | undefined {
  if (r.slipAt) return { alg: r.alg, token: r.slipAt.token };
  if (r.kind === "f2l") return undefined;
  const vs = variants(r.kind, r.name);
  const alg = bareTokens(r.alg || ((vs.find((v) => v.isDefault) ?? vs[0])?.alg ?? ""));
  const failed = xs.filter((x) => x.faults.some((f) => IN_ALGORITHM.has(f.kind)));
  const times = new Map<number, number>();
  for (const x of failed) {
    const at = leftAt(alg, x.turns.map((t) => t.move));
    if (at !== null) times.set(at, (times.get(at) ?? 0) + 1);
  }
  const [token, n] = [...times].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  return n >= 2 && n * 2 >= failed.length ? { alg: alg.join(" "), token } : undefined;
}

const text = (moves: readonly string[]) => reduceGroups(moves).map((g) => Object.keys(g.net).sort().map((f) => f + g.net[f]).join("")).join(" ");
const faceTurns = (tokens: readonly string[]) => (tokens.length ? formatAlg(toFaceTurns(tokens.join(" ")).moves).split(" ").filter(Boolean) : []);

/** `turns`: the cross down, from any side, from the first that is not of the top. The written turn that was due when they left the algorithm; null: they never followed it, or did it all. */
export function leftAt(tokens: readonly string[], turns: readonly string[]): number | null {
  const made = new Set([0, 1, 2, 3].flatMap((y) => turnedBy(turns, y).map((_, i, all) => `${y}|${text(all.slice(0, i + 1))}`)));
  for (let k = tokens.length; k > 0; k--) {
    if (isRotation(tokens[k - 1])) continue;
    const due = text(faceTurns(tokens.slice(0, k)));
    if (![0, 1, 2, 3].some((y) => made.has(`${y}|${due}`))) continue;
    while (k < tokens.length && isRotation(tokens[k])) k++;
    return k < tokens.length ? k : null;
  }
  return null;
}

const isTop = (t: string) => /^U(2'?|')?$/.test(t);
/** The same turn in another writing of the algorithm; null: it is another algorithm. */
export function placeIn(alg: string, at: Place): number | null {
  if (keyOfAlg(alg) !== keyOfAlg(at.alg)) return null;
  const split = (a: string) => {
    const all = tokensOf(a);
    const lead = Math.max(0, all.findIndex((t) => !isTop(t)));
    return { all, lead, before: (i: number) => faceTurns(all.slice(lead, i)).length };
  };
  const from = split(at.alg);
  const to = split(alg);
  const made = from.before(at.token);
  for (let i = to.lead; i < to.all.length; i++) if (!isRotation(to.all[i]) && to.before(i) === made) return i;
  return null;
}
