/**
 * "See it from two sides": any case of the set, from any of its four sides,
 * and only the top, the front and the right to go by. Which one comes next.
 *
 * Mixed on purpose: twenty times the same case never asks which it is
 * (docs/coach/01-research.md, S25). Not evenly mixed: a case the user is slow
 * to see or takes for another one comes up more often, and one that has just
 * been missed is back after a few others, from another side as chance has it.
 * How much more often is a rule of thumb.
 *
 * Pure.
 */

import { OLL_CASES, PLL_CASES } from "@wodzik/cubecore/cfop";
import type { TimedMove } from "./turns";
import type { AlikeData, LastLayer } from "./alikes";
import { FLOW_MS } from "./lastTurn";

/** One try, oldest first. */
export interface SeeTry {
  name: string;
  passed: boolean;
  /** How long it took to see. */
  ms: number | null;
}

/** Slow to see: this many times the usual look. */
const SLOW_TIMES = 1.25;
/** A missed case is back after this many others. */
export const BACK_AFTER = 4;

const median = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;

/** How often each case should come up, against 1 for one that is no trouble. `leave`: cases not to ask (their algorithm is not known). */
export function seeWeights(kind: LastLayer, { mixedUp, looks }: AlikeData, tries: readonly SeeTry[], leave: ReadonlySet<string> = new Set()): Map<string, number> {
  const usual = median([...looks.values()]);
  const own = median(tries.flatMap((t) => (t.passed && t.ms !== null ? [t.ms] : [])));
  const out = new Map<string, number>();
  for (const { id } of kind === "oll" ? OLL_CASES : PLL_CASES) {
    if (leave.has(id)) continue;
    let w = 1;
    if (looks.size >= 5 && (looks.get(id) ?? 0) > usual * SLOW_TIMES) w += 2;
    if (mixedUp.some((m) => m.was !== m.did && (m.was === id || m.did === id))) w += 2;
    // what the exercise itself has seen last of it
    const last = tries.filter((t) => t.name === id).slice(-3);
    if (last.some((t) => !t.passed)) w += 2;
    else if (last.length >= 2 && last.every((t) => t.passed) && own > 0 && median(last.flatMap((t) => t.ms ?? [])) > own * SLOW_TIMES) w += 1;
    out.set(id, w);
  }
  return out;
}

/** The next case. `gone`: names of this sitting so far, `missed` those of them not seen right, both oldest first. */
export function nextToSee(weights: ReadonlyMap<string, number>, gone: readonly { name: string; missed: boolean }[], random: () => number = Math.random): string {
  // the one whose time has come: missed, and not asked again since
  const due = gone.findIndex((g, i) => g.missed && gone.length - i > BACK_AFTER && !gone.slice(i + 1).some((x) => x.name === g.name));
  if (due >= 0) return gone[due].name;
  const just = new Set(gone.slice(-3).map((g) => g.name));
  const open = [...weights].filter(([name]) => !just.has(name));
  const pool = open.length ? open : [...weights];
  let x = random() * pool.reduce((a, [, w]) => a + w, 0);
  for (const [name, w] of pool) if ((x -= w) < 0) return name;
  return pool[pool.length - 1][0];
}

/**
 * How long it took to see the case: until the first turn, and every stop after
 * a turn of the top as well. Whoever turns the top first and looks then has not
 * seen it at the first turn.
 */
export function seenAfter(moves: readonly TimedMove[], shownAt: number, top: string): number {
  if (!moves.length) return 0;
  let ms = Math.max(0, moves[0].at - shownAt);
  for (let i = 1; i < moves.length && moves[i - 1].move[0] === top; i++) {
    const gap = moves[i].at - moves[i - 1].at;
    if (gap > FLOW_MS) ms += gap;
  }
  return ms;
}
