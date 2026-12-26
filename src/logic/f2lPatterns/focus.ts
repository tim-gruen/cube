/**
 * Scrambles that bring up what a pattern is about: the drill goes on as it
 * is, only the F2Ls it hands out hold more of it. All four pairs stay open, so
 * there is always a next pair to look for.
 *
 *   slot, back  that pair (both at the back) is not among the easy ones to
 *               begin with, so it has to be found while others go in
 *   hidden      two pairs have a piece in the slot at the back left
 *   stuck       three pairs have a piece in another slot
 *
 *   case        one case comes up as the second pair, right after an easy one:
 *               built backwards, by chance it would take hundreds of tries
 *
 * Pure but for the random states.
 */

import { type State, applyMoves, checks, formatMove, invert, toFaceTurns } from "@wodzik/cubecore/core";
import { SCRAMBLE_PRESETS, randomState } from "@wodzik/cubecore/solve";
import type { PairSlot } from "../lookahead/turns";
import { F2L_WAYS } from "./cases";
import { goodSolution } from "./good";
import { piecesOf } from "./read";

export type Focus = { kind: "slot"; slot: PairSlot } | { kind: "back" | "hidden" | "stuck" } | { kind: "case"; caseId: string; slot: PairSlot };

/** How much of it an F2L (seen with the cross down, as held) has, 0 … 1. 1: take it. */
export function fits(v: State, focus: Focus): number {
  const at = checks.SLOTS.map((slot) => ({ slot, ...piecesOf(v, slot) }));
  switch (focus.kind) {
    case "case":
      return goodSolution(v, focus.slot)?.caseId === focus.caseId ? 1 : 0;
    case "hidden":
      return at.filter((p) => p.slot !== "BL" && (p.corner === "BL" || p.edge === "BL")).length / 2;
    case "stuck":
      return Math.min(3, at.filter((p) => [p.corner, p.edge].some((s) => s !== null && s !== p.slot)).length) / 3;
    default: {
      const turns = new Map(checks.SLOTS.map((s) => [s, goodSolution(v, s)?.turns ?? 0]));
      const easier = (s: PairSlot) => checks.SLOTS.filter((o) => o !== s && turns.get(o)! < turns.get(s)!).length;
      if (focus.kind === "slot") return Math.min(2, easier(focus.slot)) / 2;
      return (Math.min(2, easier("BL")) + Math.min(2, easier("BR"))) / 4;
    }
  }
}

/** The pair before the case: three or four turns, so that it goes in without a thought. */
const EASY = ["F2L 1", "F2L 2", "F2L 3", "F2L 4"];
const AUFS = ["", "U", "U2", "U'"];
/** An F2L in which the case is there once an easy pair is in; null: not from this state. */
export function withCase(v: State, focus: Extract<Focus, { kind: "case" }>, random: () => number): State | null {
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)];
  const others = checks.SLOTS.filter((s) => s !== focus.slot);
  const first = pick(others);
  let s = v;
  // both pairs in, then taken out again: the case last, so that it is what is left after the easy one
  for (const slot of [focus.slot, first]) {
    const way = goodSolution(s, slot);
    if (!way && !checks.pairSolved(s, slot)) return null;
    if (way) s = applyMoves(s, way.tokens.join(" "));
  }
  for (const [slot, id] of [[focus.slot, focus.caseId], [first, pick(EASY)]] as const) {
    const way = F2L_WAYS[slot][id]?.[0];
    if (!way) return null;
    s = applyMoves(s, [...invert(toFaceTurns(way).moves).map(formatMove), pick(AUFS)].join(" ").trim());
    if (goodSolution(s, slot)?.caseId !== id) return null;
  }
  if (checks.solvedPairs(s).length) return null;
  // what the solver is meant to do does lead there
  const easy = goodSolution(s, first)!;
  return goodSolution(applyMoves(s, easy.tokens.join(" ")), focus.slot)?.caseId === focus.caseId ? s : null;
}

/** Tried at most; then the best of them is taken. */
const SAMPLES = 60;
/** An F2L seen with the cross down. One yield for each looked at, so that a caller can do it in slices. */
export function* f2lFor(focus: Focus, random: () => number = Math.random): Generator<void, State> {
  let best: State | null = null;
  let score = -1;
  for (let i = 0; i < SAMPLES && score < 1; i++) {
    const v = randomState({ solved: SCRAMBLE_PRESETS.f2l.solved, random });
    if (checks.solvedPairs(v).length) continue;
    if (focus.kind === "case") {
      const made = withCase(v, focus, random);
      if (made) return made;
      yield;
      continue;
    }
    const s = fits(v, focus);
    if (s > score) [best, score] = [v, s];
    yield;
  }
  return best ?? randomState({ solved: SCRAMBLE_PRESETS.f2l.solved, random });
}
