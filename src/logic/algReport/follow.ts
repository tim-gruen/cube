/**
 * An algorithm as it is written, laid over the turns the cube reported: when
 * each written turn was done.
 *
 * Pure.
 */

import "../sameSideTwice";
import { SequenceTracker, parseAlg, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { isRotation, tokensOf } from "../algDrill/turns";
import { keyOf, listedKeys, turnedBy } from "./read";
import type { Execution, ReportKind } from "./types";

/** Whether the written turn at the end turns the top: after an x a U is another side. */
function endsOnTop(tokens: readonly string[]): boolean {
  const turns = toFaceTurns(tokens.join(" ")).moves;
  const before = toFaceTurns(tokens.slice(0, -1).join(" ")).moves.length;
  return turns.length > before && turns.slice(before).every((m) => m.family === "U");
}

/** The written algorithm without what is only there to meet the case: the top turned at both ends, a rotation at the end. */
export function bareTokens(alg: string): string[] {
  const tokens = tokensOf(alg);
  while (tokens.length && /^U(2'?|3|')?$/.test(tokens[0])) tokens.shift();
  while (tokens.length && (isRotation(tokens.at(-1)!) || endsOnTop(tokens))) tokens.pop();
  return tokens;
}

export interface Written {
  /** As listed; an unlisted one as the cube reported it, half turns joined. */
  alg: string;
  tokens: string[];
  listed: boolean;
  key: string;
  ys: number[];
}

/** From how the cube was held to how the algorithm is written, in quarter turns; more than one when the turns look the same from two sides. */
const shifts = (x: Execution, w: Pick<Written, "ys">): number[] => {
  const { ys } = keyOf(x.turns.map((t) => t.move));
  return [...new Set(ys.flatMap((e) => w.ys.map((c) => (c - e + 4) % 4)))];
};

/**
 * Which way of writing them the user has in mind, for executions of one key.
 * "r U R' U' r'" and "L F U' F' L'" are the same turns, from another side and
 * with other fingers: where the gyroscope knew how the cube was held, that
 * decides; then the order of the list, the best known first.
 */
export function writtenAs(kind: ReportKind, name: string, xs: readonly Execution[]): Written {
  const { key } = xs[0];
  const known = xs.filter((x) => x.side !== null && x.whole);
  let best: Written | null = null;
  let most = -1;
  if (kind !== "f2l")
    for (const l of listedKeys(kind, name)) {
      if (l.key !== key) continue;
      const tokens = bareTokens(l.alg);
      // a rotation inside it is another way to hold the same turns: only where the list has nothing else
      const votes = known.filter((x) => shifts(x, l).includes(x.side!)).length * 2 + (tokens.some(isRotation) && !isRotation(tokens[0]) ? 0 : 1);
      if (votes > most) [best, most] = [{ alg: l.alg, tokens, listed: true, key, ys: l.ys }, votes];
    }
  if (best) return best;
  // not listed: as most of them were held, or from the side that makes it R turns
  const x = known[0] ?? xs[0];
  const turns = joined(x.turns.map((t) => t.move));
  const side = known[0] ? known[0].side! : [0, 1, 2, 3].reduce((a, b) => (count(turnedBy(turns, 4 - b)) > count(turnedBy(turns, 4 - a)) ? b : a));
  const tokens = turnedBy(turns, (4 - side) % 4);
  return { alg: tokens.join(" "), tokens, listed: false, key, ys: keyOf(tokens).ys };
}
const count = (turns: readonly string[]) => turns.filter((t) => t[0] === "R").length;

/** Quarter turns of one side in a row as one written turn. */
export function joined(moves: readonly string[]): string[] {
  const out: string[] = [];
  const quarters = (m: string) => (m.includes("2") ? 2 : m.includes("'") ? 3 : 1);
  for (const m of moves) {
    const last = out.at(-1);
    if (last?.[0] !== m[0]) {
      out.push(m);
      continue;
    }
    out.pop();
    const n = (quarters(last) + quarters(m)) % 4;
    if (n) out.push(m[0] + ["", "", "2", "'"][n]);
  }
  return out;
}

export interface Followed {
  /** Ms after the first turn at which each written turn was done; a rotation: with the turn before it. */
  done: number[];
  /** The written turn that was due when each undone stretch began (Execution.undone). */
  slips: number[];
}

/** Null: these turns are not this algorithm from any side. */
export function follow(x: Execution, w: Written): Followed | null {
  const gone = new Set(x.undone.flatMap(({ from, to }) => Array.from({ length: to - from + 1 }, (_, i) => from + i)));
  let kept = x.turns.flatMap((t, i) => (gone.has(i) ? [] : [{ ...t, i }]));
  const first = kept.findIndex((t) => t.move[0] !== "U");
  kept = kept.slice(Math.max(0, first));
  return walk(x, w, kept) ?? walk(x, w, withoutLastTop(kept));
}

/** The last turn of the top done before the D the algorithm ends with: it is no part of it. */
function withoutLastTop<T extends { move: string }>(turns: readonly T[]): T[] {
  let i = turns.length;
  while (i > 0 && "UD".includes(turns[i - 1].move[0])) i--;
  return turns.filter((t, k) => k < i || t.move[0] !== "U");
}

function walk(x: Execution, w: Written, turns: readonly { move: string; at: number; i: number }[]): Followed | null {
  const t0 = x.turns[0].at;
  for (const d of shifts(x, w)) {
    const tracker = new SequenceTracker(w.tokens.join(" "), solvedState());
    const done: number[] = [];
    const next = () => tracker.steps[tracker.progress.done]?.token ?? w.tokens.length;
    /** By turn of the cube, what was due before it. */
    const due = new Map<number, number>();
    for (const t of turns) {
      due.set(t.i, next());
      const [m] = turnedBy([t.move], (4 - d) % 4);
      if (parseAlg(m).some((one) => tracker.push(one).undo.length > 0)) continue;
      // every written turn before the one that is due now has come to its end
      while (done.length < next()) done.push(t.at - t0);
    }
    if (!tracker.progress.complete) continue;
    const slips = x.undone.map(({ to }) => due.get(turns.find((t) => t.i > to)?.i ?? -1) ?? 0);
    return { done, slips };
  }
  return null;
}
