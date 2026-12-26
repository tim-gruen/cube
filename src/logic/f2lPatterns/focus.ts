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
 * Pure but for the random states.
 */

import { type State, checks } from "@wodzik/cubecore/core";
import { SCRAMBLE_PRESETS, randomState } from "@wodzik/cubecore/solve";
import type { PairSlot } from "../lookahead/turns";
import { goodSolution } from "./good";
import { piecesOf } from "./read";

export type Focus = { kind: "slot"; slot: PairSlot } | { kind: "back" | "hidden" | "stuck" };

/** How much of it an F2L (seen with the cross down, as held) has, 0 … 1. 1: take it. */
export function fits(v: State, focus: Focus): number {
  const at = checks.SLOTS.map((slot) => ({ slot, ...piecesOf(v, slot) }));
  switch (focus.kind) {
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

/** Tried at most; then the best of them is taken. */
const SAMPLES = 60;
/** An F2L seen with the cross down. One yield for each looked at, so that a caller can do it in slices. */
export function* f2lFor(focus: Focus, random: () => number = Math.random): Generator<void, State> {
  let best: State | null = null;
  let score = -1;
  for (let i = 0; i < SAMPLES && score < 1; i++) {
    const v = randomState({ solved: SCRAMBLE_PRESETS.f2l.solved, random });
    if (checks.solvedPairs(v).length) continue;
    const s = fits(v, focus);
    if (s > score) [best, score] = [v, s];
    yield;
  }
  return best ?? randomState({ solved: SCRAMBLE_PRESETS.f2l.solved, random });
}
