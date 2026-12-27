/**
 * Which pair was taken, of those that were open. Every pair still to be solved
 * is an option at the start of the next one. An easier one was passed over
 * only when all of this holds, so that what is left is no matter of taste:
 *
 *   - both its pieces were on top, where nothing hides them;
 *   - it takes few turns (EASY) and at least CLEAR fewer than the pair taken,
 *     as it was really turned if that was shorter than a good solution;
 *   - taking it first is shorter for the F2L as a whole (SAVES): an easy pair
 *     that is still as easy one pair later has cost nothing. For the pair
 *     taken that is counted from the position the solver really made, so a pair
 *     that set the next one up gets the credit for it.
 *
 * "For the F2L as a whole" looks one pair ahead: the pair, and good solutions
 * of all the others from where they then are. What those in turn do to each
 * other nobody sees while solving either.
 *
 * Pure; states are seen with the cross on D (`view`).
 */

import { type Frame, type State, applyMoves, checks } from "@wodzik/cubecore/core";
import { goodSolution } from "../f2lPatterns/good";
import { heldSlot } from "../f2lPatterns/held";
import { cornerSlot, edgeSlot, joined, onTop, pairAt } from "../f2lPatterns/where";
import type { PairSlot } from "../lookahead/turns";

/** An easy pair takes at most this many turns: fewer than the usual eight. */
export const EASY = 7;
/** … and so many fewer than the pair taken. */
export const CLEAR = 3;
/** Turns the F2L as a whole has to be shorter by. */
export const SAVES = 2;

export interface Option {
  slot: PairSlot;
  turns: number;
  /** Both pieces on top. */
  onTop: boolean;
  /** Side by side already, colours matching. */
  joined: boolean;
  /** A piece in another pair's slot. */
  stuck: boolean;
  /** Turns of this pair and, after it, of good solutions of the others. */
  whole: number;
}

const restOf = (v: State) => checks.SLOTS.reduce((a, s) => a + (goodSolution(v, s)?.turns ?? 0), 0);

/** Every open pair, as it would be solved next. */
export function optionsAt(v: State): Option[] {
  return checks.SLOTS.flatMap((slot): Option[] => {
    const good = goodSolution(v, slot);
    const at = good && pairAt(v, slot);
    if (!good || !at) return [];
    const [c, e] = [cornerSlot(at), edgeSlot(at)];
    return [{ slot, turns: good.turns, onTop: onTop(at), joined: joined(v, at), stuck: (c !== null && c !== slot) || (e !== null && e !== slot), whole: good.turns + restOf(applyMoves(v, good.tokens.join(" "))) }];
  });
}

/** `a` rather than `b`, and no matter of taste. */
export const clearlyEasier = (a: Option, b: Option) => a.onTop && a.turns <= EASY && b.turns - a.turns >= CLEAR && b.whole - a.whole >= SAVES;

export interface Choice {
  /** The easiest pair there was. */
  easy: PairSlot;
  /** As held; null: the grip is not known. */
  held: PairSlot | null;
  turns: number;
  joined: boolean;
  passed: boolean;
  /** Turns the F2L was longer for it; 0: not passed over. */
  saves: number;
}

/**
 * The choice at the start of a pair; null: there was none to speak of (no
 * pair clearly easier than another one). `after`: the position the solver made
 * of it, `used`: with so many turns.
 */
export function choiceOf(v: State, taken: PairSlot, used: number, after: State, cross: Frame, grip: Frame | null): Choice | null {
  const options = optionsAt(v);
  if (options.length < 2) return null;
  const easy = options.filter((a) => options.some((b) => clearlyEasier(a, b))).sort((a, b) => a.whole - b.whole || a.turns - b.turns)[0];
  const own = options.find((o) => o.slot === taken);
  if (!easy || !own) return null;
  const turns = Math.min(own.turns, used);
  const took: Option = { ...own, turns, whole: Math.min(own.whole, turns + restOf(after)) };
  const passed = easy.slot !== taken && clearlyEasier(easy, took);
  return {
    easy: easy.slot,
    held: grip && heldSlot(easy.slot, cross, grip),
    turns: easy.turns,
    joined: easy.joined,
    passed,
    saves: passed ? took.whole - easy.whole : 0,
  };
}
