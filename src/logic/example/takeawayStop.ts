/**
 * The sentence an analysis opens with (insights/takeaway), as the first moment
 * of going through the solve: so both speak about the same thing in the same
 * words. Where a stop of its kind is there it is that one; else the step it
 * was in, as it was turned, with the place marked, and the way to repeat.
 *
 * Pure.
 */

import { FRAMES, type Frame, type State, applyMoves, checks, view } from "@wodzik/cubecore/core";
import { goodSolution } from "../f2lPatterns/good";
import { FREE_BEAT_MS } from "../f2lPatterns/rows";
import { heldLetter } from "../insights/held";
import type { Takeaway } from "../insights/takeaway";
import { type TimedMove, turnsOf } from "../lookahead/turns";
import { lastLayerWay } from "./solve";
import { type Line, type Stop, rankOf, words } from "./stops";
import type { LastLayerAlgs } from "./types";
import type { Wanted } from "./wanted";

const pairOf = (unit: string | null) => (unit?.startsWith("f2l-") ? Number(unit.slice(4)) : undefined);
export function wantedForTakeaway(t: Pick<Takeaway, "id" | "unit">): Wanted {
  const n = pairOf(t.unit);
  switch (t.id) {
    case "cross_wait":
      return { kinds: ["cross-stop"] };
    case "cross_moves":
      return { kinds: ["cross"] };
    case "first_pair":
    case "pair_gap":
      return { kinds: ["wait"], n };
    case "f2l_moves":
      return { kinds: ["way"], n };
    case "oll_look":
      return { kinds: ["oll"] };
    case "pll_look":
      return { kinds: ["pll"] };
    case "final_auf":
      return { kinds: ["last"] };
    default:
      return { kinds: [] };
  }
}

export interface Unit {
  /** Moves [from, to) of the solve. */
  from: number;
  to: number;
  n: number;
  /** As held when it began, else the cross frame. */
  frame: Frame;
}
/** Null: nothing cost enough to be one, or its place is not known. */
export function takeawayStop(t: Takeaway, stops: readonly Stop[], scrambled: State, moves: readonly TimedMove[], unit: Unit | null, algs: LastLayerAlgs): Stop | null {
  if (t.id === "clean") return null;
  const wanted = wantedForTakeaway(t);
  const found = stops.filter((s) => rankOf(s, wanted) !== null).sort((a, b) => b.ms - a.ms)[0];
  // two ways to measure one wait would be two numbers for it
  if (found) return t.what.startsWith("You ") ? { ...found, title: t.what } : found;
  // going through the solve is where the analysis would send one
  const text = (t.next ?? "").split(/(?<=\.) /).filter((x) => !/\banalysis\b/.test(x)).join(" ");
  if (!unit || !text) return null;
  const own = moves.slice(unit.from, unit.to);
  const list = turnsOf(own, FREE_BEAT_MS);
  if (!list.length) return null;
  const tokens = list.map((x) => heldLetter(unit.frame, x.quarters === 2 ? `${x.move[0]}2` : x.move));
  // the turn a move of the solve belongs to
  const turnAt = (move: number) => Math.max(0, list.findIndex((x) => x.last >= move - unit.from));
  const steps = [];
  if (t.span && t.span.toMove >= unit.from && t.span.toMove < unit.to) {
    const from = t.span.wait ? turnAt(t.span.toMove) : turnAt(t.span.fromMove);
    const to = t.span.wait ? list.length : turnAt(t.span.toMove) + 1;
    if (from > 0) steps.push({ from: 0, to: from, label: t.span.wait ? "Up to the stop" : "Before it" });
    // the stop was before all of it: nothing to mark
    if (from > 0 || !t.span.wait) steps.push({ from, to, label: t.span.wait ? "What came next" : "Here it went wrong" });
  }
  const state = applyMoves(scrambled, moves.slice(0, unit.from).map((m) => m.move).join(" "));
  const v = view(state, unit.frame);
  const after = applyMoves(v, tokens.join(" "));
  const slot = unit.n > 0 && unit.n < 5 ? (checks.SLOTS.find((s) => !checks.pairSolved(v, s) && checks.pairSolved(after, s)) ?? null) : null;
  let better: Line | null = null;
  if (slot) {
    const good = goodSolution(v, slot);
    if (good) better = { label: `A good way, ${good.turns} ${good.turns === 1 ? "turn" : "turns"}`, tokens: words(good.written), watch: slot };
  } else if (unit.n >= 5) {
    const way = lastLayerWay(v, unit.n === 5 ? "oll" : "pll", algs);
    if (way) better = { label: way.own ? "Your algorithm" : "The usual algorithm", tokens: words(way.written), watch: null };
  }
  return {
    kind: "own",
    n: unit.n,
    ms: t.ms,
    title: t.what,
    text,
    frameId: FRAMES[unit.frame.id].id,
    state,
    show: { label: "As you turned it", tokens, watch: slot, ...(steps.length && { steps }) },
    // what was turned was the good way: then once is enough
    own: better?.tokens.join() === tokens.join() ? null : better,
  };
}
