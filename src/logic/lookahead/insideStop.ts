/**
 * A stop inside a pair, and what answers it. The next pair does not: whoever
 * looks for that stops here all the more often (docs/coach/15-critique-3.md).
 * What the turns of this pair show, first that fits:
 *
 *   case   a case that stops this solver again and again (f2lPatterns/halts)
 *   way    a way that is clearly longer than needed: the shorter one, written
 *          for the pair at the front right, so that it fits however the cube
 *          was held
 *   peek   only the top had been turned: still looking for the pair
 *   start  it stopped after its first turns: begun before the way was decided
 *   end    it stopped before its last ones, joined already
 *   null   none of these: decide the whole pair first
 *
 * One stop proves none of it. So the fact is a fact, and the rest is what to
 * do in the next one, not a finding about the solver.
 *
 * Pure.
 */

import { FRAMES, unreframe, view } from "@wodzik/cubecore/core";
import { clearlyBetter, goodSolution } from "../f2lPatterns/good";
import { heldSlot, heldTokens } from "../f2lPatterns/held";
import { type RawF2l, read } from "../f2lPatterns/rows";
import { slotColours } from "../stepFocus";
import { INSIDE, NEXT, instruction } from "../practice/howTo";
import { type PairSlot, searching } from "./turns";

/** Turns after which a stop is still one at the start, and before the end one at the end. */
const START = 2;
const END = 3;

export type InsideWhy = "case" | "way" | "peek" | "start" | "end" | null;
export interface InsideStop {
  ms: number;
  /** 1 … 4: its place in the order. */
  pair: number;
  slot: PairSlot;
  /** "green-red". */
  colours: string;
  why: InsideWhy;
  /** What to do about it. */
  next: string;
}

/** `pair`: the one it stopped in, else the one with the longest gap. `ms`: the stop as it was judged. `halting`: cases this solver often stops in. */
export function insideStop(raw: RawF2l, { pair, ms, known, halting = [] }: { pair?: number; ms: number; known?: ReadonlySet<string>; halting?: readonly string[] }): InsideStop | null {
  const { turns, views, pairs, lost } = read(raw, known);
  const top = raw.frame.face.U;
  let best: { k: number; after: number; ms: number } | null = null;
  pairs.forEach((p, k) => {
    // two that went in at once have two places
    if (pair !== undefined && (pair < p.n || pair >= p.n + p.slots.length)) return;
    for (let i = p.first; i < p.last; i++) {
      const gap = turns[i + 1].from - turns[i].to;
      if (gap > (best?.ms ?? -1)) best = { k, after: i - p.first + 1, ms: gap };
    }
  });
  if (!best) return null;
  const { k, after } = best as { k: number; after: number };
  const p = pairs[k];
  const slot = p.slots[0];
  const at = { ms, pair: pair ?? p.n, slot, colours: slotColours(slot, raw.frame).join("-") };
  const caseId = p.good?.caseId;
  if (caseId && halting.includes(caseId)) return { ...at, why: "case", next: INSIDE.case(caseId) };
  // turns taken back are not its way
  if (p.good && !lost.some((l) => l.pair === k)) {
    const grip = FRAMES.find((f) => f.face.D === raw.frame.face.D && heldSlot(slot, raw.frame, f) === "FR");
    const begin = p.first > 0 ? turns[p.first - 1].last + 1 : 0;
    const way = grip && goodSolution(view(unreframe(views[begin], raw.frame), grip), "FR");
    if (way && clearlyBetter(way, heldTokens(p.tokens, raw.frame, grip))) return { ...at, why: "way", next: INSIDE.way(p.used, way.turns, way.tokens.join(" ")) };
  }
  // turns of the top before the first one of a side are no way yet
  const begun = after - (searching(turns, p, top).length - 1);
  if (begun <= 0) return { ...at, why: "peek", next: instruction(NEXT.peek) };
  if (begun <= START) return { ...at, why: "start", next: INSIDE.start };
  if (p.last - p.first + 1 - after <= END) return { ...at, why: "end", next: INSIDE.end };
  return { ...at, why: null, next: INSIDE.whole };
}
