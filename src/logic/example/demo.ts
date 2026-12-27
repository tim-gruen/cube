/**
 * What looking ahead looks like: an F2L the solver just did, turned at the
 * solver's own speed without the stops between the pairs. As soon as a pair
 * only has to go in, it is the next one that is in colour. So the colour goes
 * where the eyes should go, and nothing else has to be explained.
 *
 *   demoOf(raw)     the turns, and when each next pair lights up. The solver's
 *                   own order when it was fine, a pair that took clearly more
 *                   turns than needed put in the usual way; else the example's
 *   watchedAt       the pair in colour after so many turns
 *   waitsOf(raw)    the wait before the second, third and fourth pair, the same
 *                   measure for the solve and for every try afterwards
 *   changed(waits)  a sentence, only once there are tries enough
 *
 * Pure. All letters and slots as the cube was held when the F2L began.
 */

import { CORNER_FACELETS, EDGE_FACELETS, FRAMES, type Frame, type Mask, type State, applyMove, applyMoves, buildMask, checks, formatMove, parseAlg, simplify, view } from "@wodzik/cubecore/core";
import { clearlyBetter, goodSolution, solves } from "../f2lPatterns/good";
import { heldSlot, heldTokens } from "../f2lPatterns/held";
import { type RawF2l, read } from "../f2lPatterns/rows";
import { cornerSlot, edgeSlot, pairAt } from "../f2lPatterns/where";
import { focusRule } from "../stepFocus";
import { type PairSlot, gapBefore, moveOf } from "../lookahead/turns";

export interface DemoPair {
  slot: PairSlot;
  /** Its turns: from … to - 1 in `tokens`. */
  from: number;
  to: number;
  /** After so many turns of the whole it only has to go in: the eyes go on. */
  free: number;
  /** While it is looked for one of its pieces is out of sight, from the better side as well. */
  behind: boolean;
}
export interface Demo {
  frameId: number;
  /** The cube with its cross done (physical). */
  start: State;
  tokens: string[];
  pairs: DemoPair[];
  /** ms from one turn to the next, the solver's own inside the pairs. */
  beatMs: number;
  /** own: turn for turn. order: the own order, pairs that were a detour turned the usual way. */
  from: "own" | "order" | "example";
  /** The side it is looked at from: the one from which hardly a piece to look for is out of sight. */
  side: "right" | "left";
}

/** An own F2L of no more turns than this needs no example beside it: what fast solvers take (docs/coach/01, S5). */
export const GOOD_TURNS = 30;
/** The own order is taken as long as it needs hardly more turns than the example. */
const FINE = 4;
/** An insert. Whoever does it no longer looks at it, joined before or not. */
const INSERT = 3;
const FASTEST_MS = 120;
const SLOWEST_MS = 1200;
const USUAL_MS = 300;

const colour = (s: number) => Math.floor(s / 9);
/** Corner and edge side by side with their colours matching, wherever on the cube that is. */
export function together(v: State, slot: PairSlot): boolean {
  const at = pairAt(v, slot);
  if (!at) return false;
  const corner = CORNER_FACELETS[Math.floor(at.corner / 3)];
  // the two sides of the edge have to be two sides of the corner, in the same colours
  return EDGE_FACELETS[at.edge >> 1].every((e) => corner.some((c) => colour(c) === colour(e) && colour(v[c]) === colour(v[e])));
}

/** After how many of these turns the pair only has to go in. */
export function freeAfter(before: State, slot: PairSlot, tokens: readonly string[]): number {
  let v = before;
  let since: number | null = together(v, slot) ? 0 : null;
  tokens.forEach((t, i) => {
    v = applyMove(v, moveOf(t));
    since = together(v, slot) ? (since ?? i + 1) : null;
  });
  return Math.min(since ?? tokens.length, Math.max(0, tokens.length - INSERT));
}

const median = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
/** From one turn to the next inside the pairs, the middle one. */
function ownBeat(raw: RawF2l): number {
  const { turns, pairs } = read(raw);
  const gaps = pairs.flatMap((p) => turns.slice(p.first + 1, p.last + 1).map((t, i) => t.from - turns[p.first + i].from));
  return Math.min(SLOWEST_MS, Math.max(FASTEST_MS, median(gaps) ?? USUAL_MS));
}

export type Turned = { slot: PairSlot; tokens: readonly string[] }[];
const count = (t: Turned) => t.reduce((a, p) => a + p.tokens.length, 0);

/** The own order; null: two pairs at once, or no way on from there. */
function ownPairs(raw: RawF2l, held: Frame): { pairs: Turned; exact: boolean } | null {
  const { pairs, lost } = read(raw);
  if (pairs.some((p) => p.slots.length !== 1)) return null;
  let v = view(raw.start, held);
  let exact = true;
  const out: Turned = [];
  for (const [k, p] of pairs.entries()) {
    const slot = heldSlot(p.slots[0], raw.frame, held);
    if (!slot) return null;
    const good = goodSolution(v, slot);
    // a top turned on in two goes is one turn when nobody stops
    const own = simplify(parseAlg(heldTokens(p.tokens, raw.frame, held).join(" "))).map(formatMove);
    // one pair turned another way: the pieces of the later ones lie elsewhere
    if (exact && (lost.some((l) => l.pair === k) || !solves(v, slot, own) || (good && clearlyBetter(good, own)))) exact = false;
    const tokens = exact ? own : good?.tokens;
    if (!tokens?.length) return null;
    out.push({ slot, tokens });
    v = applyMoves(v, tokens.join(" "));
  }
  return checks.f2lSolved(v) ? { pairs: out, exact } : null;
}

/** How the cube was held when the F2L began; the cross frame where that is not known. */
export function gripOf(raw: RawF2l): Frame {
  const grip = raw.grip(0);
  return grip?.face.D === raw.frame.face.D ? grip : raw.frame;
}

/**
 * From the front and the right only the back left slot cannot be seen, from
 * the left only the back right one. While a pair is looked for (from lighting
 * up to its first turn) one of its pieces is in the slot that is out of sight
 * for about 15 of 100 pairs, from the better side of the two (120 random
 * scrambles). So one view that stands still does, without a second cube: only
 * for those pairs something has to float (useDemoPlayer).
 */
function sideOf(start: State, list: Turned, pairs: readonly Omit<DemoPair, "behind">[]): Pick<Demo, "side" | "pairs"> {
  const turns = list.flatMap((p) => p.tokens);
  const views = [start];
  for (const t of turns) views.push(applyMove(views.at(-1)!, moveOf(t)));
  /** For how many turns each pair has a piece there. */
  const out = { BL: pairs.map(() => 0), BR: pairs.map(() => 0) };
  pairs.forEach((p, i) => {
    for (let n = i ? pairs[i - 1].free : 0; n <= p.from; n++) {
      const at = pairAt(views[n], p.slot);
      for (const s of ["BL", "BR"] as const) if (at && (cornerSlot(at) === s || edgeSlot(at) === s)) out[s][i]++;
    }
  });
  const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
  const side = sum(out.BR) < sum(out.BL) ? "left" : "right";
  return { side, pairs: pairs.map((p, i) => ({ ...p, behind: out[side === "left" ? "BR" : "BL"][i] > 0 })) };
}

/** `example`: solve.pairsInOrder in the frame of gripOf (slow, so asked for elsewhere). Null: no cross to begin from, nothing left to do, or no way known. */
export function demoOf(raw: RawF2l, example: Turned | null): Demo | null {
  const held = gripOf(raw);
  let v = view(raw.start, held);
  if (!checks.crossSolved(v) || checks.f2lSolved(v)) return null;
  const own = ownPairs(raw, held);
  const mine = own && (!example || count(own.pairs) <= count(example) + FINE) ? own : null;
  const list = mine?.pairs ?? example;
  if (!list?.length) return null;
  const pairs: Omit<DemoPair, "behind">[] = [];
  let at = 0;
  for (const { slot, tokens } of list) {
    pairs.push({ slot, from: at, to: at + tokens.length, free: at + freeAfter(v, slot, tokens) });
    at += tokens.length;
    v = applyMoves(v, tokens.join(" "));
  }
  const seen = sideOf(view(raw.start, held), list, pairs);
  return { ...seen, frameId: held.id, start: raw.start, tokens: list.flatMap((p) => p.tokens), beatMs: ownBeat(raw), from: mine ? (mine.exact ? "own" : "order") : "example" };
}

/** Index of the pair in colour after so many turns. */
export function watchedAt(d: Demo, done: number): number {
  const i = d.pairs.findIndex((p) => done < p.free);
  return i < 0 ? d.pairs.length - 1 : i;
}

/** Parts of the own speed the demonstration can be slowed to, and a little faster. */
export const SPEEDS = [0.3, 0.45, 0.6, 0.8, 1, 1.25] as const;
export const speedText = (s: number) => (s === 1 ? "Your speed" : `${Math.round(s * 100)} % of your speed`);

/**
 * The watched pair in colour, and nothing else: what is in its place, and the
 * pair going in, are "oriented" (one plain grey of their own, not faded
 * colours: those draw the eye too), the rest ignored. The three centres in
 * view are faded, to know the sides by.
 */
export function demoMask(d: Demo, watched: number): Mask {
  const x = d.side === "left" ? -1 : 1;
  const rule = focusRule("pair", d.pairs[watched].slot, d.pairs.slice(0, watched).map((p) => p.slot));
  return buildMask((f, c) => {
    if (c.kind === "center") return x * c.pos[0] + c.pos[1] + c.pos[2] > 0 ? "dim" : "ignored";
    const as = rule(f, c);
    return as === "dim" ? "oriented" : as;
  }, FRAMES[d.frameId]);
}

/** A half turn takes the hand longer. */
const HALF = 1.4;
export const turnTime = (token: string, beatMs: number) => (token.endsWith("2") ? HALF * beatMs : beatMs);
/** How long the next pair is in colour before its first turn, at the own speed. */
export function aheadMs(d: Demo): number[] {
  return d.pairs.slice(1).map((_, i) => d.tokens.slice(d.pairs[i].free, d.pairs[i].to).reduce((a, t) => a + turnTime(t, d.beatMs), 0));
}

/** Two pieces are found and their case is seen in about this time (rule of thumb). */
const TO_SEE_MS = 700;
/** The speed to begin with: the own one, or the fastest at which the eyes have the time. */
export function followable(d: Demo): number {
  const ahead = median(aheadMs(d)) ?? Infinity;
  return [...SPEEDS].reverse().find((s) => s <= 1 && ahead / s >= TO_SEE_MS) ?? SPEEDS[0];
}

export interface Waits {
  /** Before the second, third and fourth pair, beyond one own turn and without turning the whole cube. */
  before: number[];
  /** When each of them began, and when each pair was in: ms from the first turn. */
  at: number[];
  ends: number[];
}
/** Null: two pairs at once, or not all of them. Fewer than four when some were in with the cross. */
export function waitsOf(raw: RawF2l, beatMs: number): Waits | null {
  const { turns, views, pairs } = read(raw);
  if (pairs.length < 2 || pairs.length !== 4 - checks.solvedPairs(views[0]).length || pairs.some((p) => p.slots.length !== 1) || !checks.f2lSolved(views.at(-1)!)) return null;
  const t0 = turns[0].from;
  const gaps = pairs.slice(1).map((p) => gapBefore(turns, p, raw.frame.face.U, beatMs, raw.rotations));
  return { before: gaps.map((g) => g.waitMs), at: gaps.map((g) => turns[g.at].to - t0), ends: pairs.map((p) => turns[p.last].to - t0) };
}
/** The demonstration, measured the same way. */
export function waitsOfDemo(d: Demo): Waits {
  const at = [0];
  for (const t of d.tokens) at.push(at.at(-1)! + turnTime(t, d.beatMs));
  const ends = d.pairs.map((p) => at[p.to]);
  return { before: ends.slice(1).map(() => 0), at: ends.slice(0, -1), ends };
}
/** An F2L as a line: each pair solid, the waits left out of it. `pair`: null for a wait. */
export function lineOf(w: Waits): { from: number; to: number; pair: number | null }[] {
  return w.ends.flatMap((end, k) => {
    const from = k ? w.ends[k - 1] : 0;
    if (!k || !w.before[k - 1]) return [{ from, to: end, pair: k }];
    const [a, b] = [w.at[k - 1], w.at[k - 1] + w.before[k - 1]];
    return [{ from, to: a, pair: k }, { from: a, to: b, pair: null }, { from: b, to: end, pair: k }].filter((p) => p.to > p.from);
  });
}
export const sumOf = (w: Waits) => w.before.reduce((a, b) => a + b, 0);

/** Tries before anything is said about them. */
export const ENOUGH = 3;
/** Shorter by this much, in each of the last two, is shorter. */
const LESS = 0.3;
const LESS_MS = 500;
/** `first`: the F2L it all began with. Null: too early to say. */
export function changed(first: Waits, tries: readonly Waits[]): "shorter" | "same" | null {
  if (tries.length < ENOUGH) return null;
  const was = sumOf(first);
  return tries.slice(-2).every((t) => was - sumOf(t) >= Math.max(LESS_MS, LESS * was)) ? "shorter" : "same";
}
