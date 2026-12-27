/**
 * An F2L's turns as the solver made them, and which pair each belongs to:
 * shared by the drill's judge (judge.ts) and the patterns over many F2Ls
 * (logic/f2lPatterns), so both mean the same by "the third pair".
 *
 * Pure.
 */

import { type Frame, type Move, type State, applyMove, checks, parseAlg, view } from "@wodzik/cubecore/core";

/** A gap of more beats than this is a stop: a beat was missed. */
export const STOP_BEATS = 1.75;

export type PairSlot = checks.Slot;
export type TimedMove = { move: string; relativeMs: number };

/** Turns as the solver makes them: a half turn is one. */
export interface Turn {
  move: string;
  /** Of its first and last quarter. */
  from: number;
  to: number;
  /** Index of its last quarter in the moves. */
  last: number;
  /** 1 or 2. */
  quarters: number;
}
/** `ends`: after so many quarters a pair was done. The next pair may begin with the same quarter once more: that is a turn of its own. */
export function turnsOf(moves: readonly TimedMove[], beat: number, ends?: ReadonlySet<number>): Turn[] {
  const out: Turn[] = [];
  moves.forEach((m, i) => {
    const prev = out.at(-1);
    // two quarters with a missed beat between them are two turns
    if (prev && !ends?.has(i) && prev.quarters === 1 && prev.move === m.move && m.relativeMs - prev.to <= beat * STOP_BEATS) {
      prev.to = m.relativeMs;
      prev.last = i;
      prev.quarters = 2;
    } else out.push({ move: m.move, from: m.relativeMs, to: m.relativeMs, last: i, quarters: 1 });
  });
  return out;
}

const parsed = new Map<string, Move>();
export function moveOf(text: string): Move {
  let m = parsed.get(text);
  if (!m) parsed.set(text, (m = parseAlg(text)[0]));
  return m;
}

/** The cube after 0, 1, 2 … quarter turns, seen with the cross down. */
export function viewsOf(start: State, frame: Frame, moves: readonly TimedMove[]): State[] {
  const out: State[] = [view(start, frame)];
  let s = start;
  for (const m of moves) {
    s = applyMove(s, moveOf(m.move));
    out.push(view(s, frame));
  }
  return out;
}

/**
 * After how many quarter turns each slot was filled for good (0: it was from the start).
 * `inHalf(i)`: view i is the middle of a half turn. The cross may stand there with a pair
 * out (the R2 of R' U2 R2 U R2 U R), which is no moment at all: that pair was not taken out,
 * and one that seems to be in there is not done yet either.
 */
export function filledAt(views: readonly State[], inHalf: (i: number) => boolean = () => false): Map<PairSlot, number> {
  const out = new Map<PairSlot, number>();
  const passing = new Set<number>();
  const had = new Set<PairSlot>();
  views.forEach((v, i) => {
    if (!checks.crossSolved(v)) return;
    if (inHalf(i) && [...had].some((s) => !checks.pairSolved(v, s))) return passing.add(i);
    for (const s of checks.solvedPairs(v)) had.add(s);
  });
  for (const slot of checks.SLOTS) {
    let at = views.length - 1;
    // back over every moment the cross stood; putting another pair in takes both apart for a few turns
    for (let i = views.length - 1; i >= 0; i--) {
      if (passing.has(i) || !checks.crossSolved(views[i])) continue;
      if (!checks.pairSolved(views[i], slot)) {
        if (inHalf(i)) continue;
        break;
      }
      at = i;
    }
    out.set(slot, at);
  }
  return out;
}

/** One pair (two when the last turn finished both) and its turns, `first` … `last` in `turns`. */
export interface Unit {
  slots: PairSlot[];
  first: number;
  last: number;
}
/** The pairs in the order they went in; those that were in from the start are left out. `filled`: where they are known to have gone in. */
export function unitsOf(views: readonly State[], turns: readonly Turn[], filledThen?: ReadonlyMap<PairSlot, number>): Unit[] {
  const middles = new Set(turns.filter((t) => t.quarters === 2).map((t) => t.last));
  const filled = [...(filledThen ?? filledAt(views, (i) => middles.has(i)))].filter(([, at]) => at > 0).sort((a, b) => a[1] - b[1]);
  const units: Unit[] = [];
  for (const [slot, at] of filled) {
    const last = turns.findIndex((t) => t.last >= at - 1);
    const prev = units.at(-1);
    if (prev && prev.last >= last) prev.slots.push(slot);
    else units.push({ slots: [slot], first: prev ? prev.last + 1 : 0, last });
  }
  return units;
}

/** One turn of the whole cube takes no longer; the rest of the gap was waiting. */
const MAX_ROTATION_MS = 600;
export type Span = { fromMs: number; toMs: number };
/** Turning the whole cube between two moments, as far as the gyroscope saw it. */
export const rotatedIn = (rotations: readonly Span[], from: number, to: number) =>
  rotations.reduce((a, r) => a + Math.min(MAX_ROTATION_MS, Math.max(0, Math.min(r.toMs, to) - Math.max(r.fromMs, from))), 0);

export interface Gap {
  /** The turn after which it begins. */
  at: number;
  /** Beyond the one beat the next turn has, without turning the whole cube. */
  waitMs: number;
  rotationMs: number;
}
export function gapAfter(turns: readonly Turn[], i: number, beat: number, rotations: readonly Span[]): Gap {
  const rotationMs = rotatedIn(rotations, turns[i].to, turns[i + 1].from);
  return { at: i, rotationMs, waitMs: Math.max(0, turns[i + 1].from - turns[i].to - beat - rotationMs) };
}
/** The turns after which the next pair is still being looked for: up to its first turn of a side. */
export function searching(turns: readonly Turn[], unit: Unit, top: string): number[] {
  const out = [unit.first - 1];
  for (let i = unit.first; i < unit.last && turns[i].move[0] === top; i++) out.push(i);
  return out;
}
/** The longest gap before a pair (not the first). */
export const gapBefore = (turns: readonly Turn[], unit: Unit, top: string, beat: number, rotations: readonly Span[]): Gap =>
  searching(turns, unit, top)
    .map((i) => gapAfter(turns, i, beat, rotations))
    .reduce((a, g) => (g.waitMs > a.waitMs ? g : a));
export const isStop = (waitMs: number, beat: number) => waitMs > beat * (STOP_BEATS - 1);
