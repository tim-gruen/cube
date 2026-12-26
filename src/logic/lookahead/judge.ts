/**
 * One try of the lookahead drill, judged: an F2L from a solved cross, turned
 * to a beat. Two things must hold, and neither can be bought with the other:
 *
 *   - no stop between two pairs: no gap there of more than STOP_BEATS beats.
 *     The beat, not the try's own speed, is the measure, so turning slowly
 *     makes a long gap no shorter, and rushing before a stop does not help;
 *   - the F2L stays with the beat: its time is at most what its turns take at
 *     the beat, and SLACK. Slow even turning has no gap that stands out, so
 *     without this it would always pass. Only as many turns count as the
 *     solver usually needs and EXTRA_TURNS: turning the top to and fro while
 *     searching keeps the beat, but costs time here.
 *
 * What is not a stop: the second quarter of a half turn (one turn, one beat),
 * and turning the whole cube, as far as the gyroscope saw it (taken off the
 * gap and off the time; the cube itself cannot tell).
 *
 * The gap "before a pair" is the longest up to that pair's first turn of a
 * side: U turns made while looking belong to the search.
 *
 * Why a stop happened is only said when the cube shows it: a piece that was
 * in the back left slot in the grip the gyroscope reports. Nothing else.
 *
 * Pure. Times are the cube's own clock (record.moves' relativeMs).
 */

import { CORNER_FACELETS, EDGE_FACELETS, FACES, type Face, type Frame, type State, applyMoves, checks, view } from "@wodzik/cubecore/core";
import { beatMs } from "./pace";

/** A gap of more beats than this is a stop: a beat was missed. */
export const STOP_BEATS = 1.75;
/** The F2L may take this much longer than its beats. */
export const SLACK = 1.15;
export const EXTRA_TURNS = 6;
/** One turn of the whole cube takes no longer; the rest of the gap was waiting. */
const MAX_ROTATION_MS = 600;

export type PairSlot = checks.Slot;

export interface TryInput {
  /** The cube when the scramble was done. */
  start: State;
  /** The cross colour down. */
  frame: Frame;
  /** Quarter turns as the cube reports them; ms from the first one. */
  moves: readonly { move: string; relativeMs: number }[];
  pace: number;
  /** Turns the solver's F2L usually takes. */
  usualTurns: number;
  /** When the whole cube was turned (gyroscope), ms from the first turn. */
  rotations?: readonly { fromMs: number; toMs: number }[];
  /** How the cube was held after this many moves (gyroscope); null: not known for sure. */
  gripAt?: (moves: number) => Frame | null;
}

/** Turns as the solver makes them: a half turn is one. */
export interface Turn {
  move: string;
  /** Of its first and last quarter. */
  from: number;
  to: number;
  /** Index of its last quarter in the moves. */
  last: number;
}
export function turnsOf(moves: TryInput["moves"], beat: number): Turn[] {
  const out: (Turn & { quarters: number })[] = [];
  moves.forEach((m, i) => {
    const prev = out.at(-1);
    // two quarters with a missed beat between them are two turns
    if (prev && prev.quarters === 1 && prev.move === m.move && m.relativeMs - prev.to <= beat * STOP_BEATS) {
      prev.to = m.relativeMs;
      prev.last = i;
      prev.quarters = 2;
    } else out.push({ move: m.move, from: m.relativeMs, to: m.relativeMs, last: i, quarters: 1 });
  });
  return out.map(({ quarters: _q, ...t }) => t);
}

export interface PairGap {
  /** The pair it came before: 2, 3 or 4 (in the order they went in). */
  pair: number;
  /** Where the gap begins. */
  fromMs: number;
  /** Beyond the one beat the next turn has, without turning the whole cube. */
  waitMs: number;
  stop: boolean;
  /** Turning the whole cube in it. */
  rotationMs: number;
  /** Pieces of the pair in the back left slot when the gap began; null: none, or not known. */
  hidden: "corner" | "edge" | "both" | null;
}
export interface Verdict {
  passed: boolean;
  /** What it failed on. */
  why: "stop" | "slow" | "turns" | null;
  timeMs: number;
  limitMs: number;
  turns: number;
  gaps: PairGap[];
  /** The longest gap between pairs. */
  worst: PairGap | null;
  /** For drawing: each pair from its first to its last turn. */
  pairs: { slots: PairSlot[]; fromMs: number; toMs: number }[];
  /** Missed beats inside the pairs, for drawing: they cost time, but do not fail it. */
  inside: { fromMs: number; waitMs: number }[];
}

/** After how many moves each slot was filled for good (0: it was from the start). */
function filledAt(input: TryInput): Map<PairSlot, number> {
  const states: State[] = [view(input.start, input.frame)];
  let s = input.start;
  for (const m of input.moves) {
    s = applyMoves(s, m.move);
    states.push(view(s, input.frame));
  }
  const out = new Map<PairSlot, number>();
  for (const slot of checks.SLOTS) {
    let at = states.length - 1;
    // back over every moment the cross stood; putting another pair in takes both apart for a few turns
    for (let i = states.length - 1; i >= 0; i--) {
      if (!checks.crossSolved(states[i])) continue;
      if (!checks.pairSolved(states[i], slot)) break;
      at = i;
    }
    out.set(slot, at);
  }
  return out;
}

const CORNER: Record<PairSlot, number> = { FR: 4, FL: 5, BL: 6, BR: 7 };
const EDGE: Record<PairSlot, number> = { FR: 8, FL: 9, BL: 10, BR: 11 };

/** Which pieces of the pair a solver holding the cube in `grip` cannot see: no side of them on top, in front or on the right. */
export function hiddenPieces(state: State, slot: PairSlot, frame: Frame, grip: Frame): PairGap["hidden"] {
  const seen = new Set<Face>([grip.face.U, grip.face.F, grip.face.R]);
  const away = (home: readonly number[]) => home.every((f) => !seen.has(FACES[Math.floor(state.indexOf(frame.map[f]) / 9)]));
  const corner = away(CORNER_FACELETS[CORNER[slot]]);
  const edge = away(EDGE_FACELETS[EDGE[slot]]);
  return corner && edge ? "both" : corner ? "corner" : edge ? "edge" : null;
}

const overlap = (r: { fromMs: number; toMs: number }, from: number, to: number) => Math.min(MAX_ROTATION_MS, Math.max(0, Math.min(r.toMs, to) - Math.max(r.fromMs, from)));

export function judge(input: TryInput): Verdict {
  const beat = beatMs(input.pace);
  const turns = turnsOf(input.moves, beat);
  const t0 = turns[0]?.from ?? 0;
  const timeMs = (turns.at(-1)?.to ?? 0) - t0;
  const rotations = input.rotations ?? [];
  const rotated = (from: number, to: number) => rotations.reduce((a, r) => a + overlap(r, from, to), 0);
  /** The gap after turn i, beyond the next turn's beat. */
  const waitAfter = (i: number) => {
    const rotationMs = rotated(turns[i].to, turns[i + 1].from);
    return { rotationMs, waitMs: Math.max(0, turns[i + 1].from - turns[i].to - beat - rotationMs) };
  };
  const isStop = (waitMs: number) => waitMs > beat * (STOP_BEATS - 1);

  // the slots in the order they were filled, those of one turn together
  const filled = [...filledAt(input)].filter(([, at]) => at > 0).sort((a, b) => a[1] - b[1]);
  const units: { slots: PairSlot[]; first: number; last: number }[] = [];
  for (const [slot, at] of filled) {
    const last = turns.findIndex((t) => t.last >= at - 1);
    const prev = units.at(-1);
    if (prev && prev.last >= last) prev.slots.push(slot);
    else units.push({ slots: [slot], first: prev ? prev.last + 1 : 0, last });
  }

  const top = input.frame.face.U;
  const between = new Set<number>();
  const gaps: PairGap[] = [];
  let pair = 1;
  units.forEach((u, k) => {
    if (k > 0) {
      let best = { at: u.first - 1, ...waitAfter(u.first - 1) };
      between.add(u.first - 1);
      for (let i = u.first; i < u.last && turns[i].move[0] === top; i++) {
        between.add(i);
        const w = waitAfter(i);
        if (w.waitMs > best.waitMs) best = { at: i, ...w };
      }
      const moves = turns[best.at].last + 1;
      const grip = input.gripAt?.(moves) ?? null;
      const state = applyMoves(input.start, input.moves.slice(0, moves).map((m) => m.move).join(" "));
      gaps.push({ pair, fromMs: turns[best.at].to - t0, waitMs: best.waitMs, rotationMs: best.rotationMs, stop: isStop(best.waitMs), hidden: grip ? hiddenPieces(state, u.slots[0], input.frame, grip) : null });
    }
    pair += u.slots.length;
  });

  const inside: Verdict["inside"] = [];
  for (let i = 0; i + 1 < turns.length; i++) {
    const { waitMs } = waitAfter(i);
    if (!between.has(i) && isStop(waitMs)) inside.push({ fromMs: turns[i].to - t0, waitMs });
  }

  const spare = rotated(t0, t0 + timeMs);
  const allowed = (n: number) => n * beat * SLACK + spare;
  const limitMs = allowed(Math.min(turns.length, input.usualTurns + EXTRA_TURNS));
  const worst = gaps.reduce<PairGap | null>((a, g) => (!a || g.waitMs > a.waitMs ? g : a), null);
  const why = gaps.some((g) => g.stop) ? "stop" : timeMs <= limitMs ? null : timeMs <= allowed(turns.length) ? "turns" : "slow";
  return {
    passed: why === null,
    why,
    timeMs,
    limitMs,
    turns: turns.length,
    gaps,
    worst,
    pairs: units.map((u) => ({ slots: u.slots, fromMs: turns[u.first].from - t0, toMs: turns[u.last].to - t0 })),
    inside,
  };
}
