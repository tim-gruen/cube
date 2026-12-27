/**
 * One try of the lookahead drill to the beat, judged: an F2L from a solved
 * cross (the steps without a beat: free.ts). Three things must hold, and none can be bought with another:
 *
 *   - no stop between two pairs: no gap there of more than STOP_BEATS beats.
 *     The beat, not the try's own speed, is the measure, so turning slowly
 *     makes a long gap no shorter, and rushing before a stop does not help;
 *   - no turns that achieve nothing (f2lPatterns/read: the top to and fro, turns
 *     taken back, a detour, a pair put in wrong). Not seeing the next pair and
 *     turning on is the same as stopping, and the beat must not reward it;
 *   - the F2L stays with the beat: its time is at most what its turns take at
 *     the beat, and SLACK. Slow even turning has no gap that stands out, so
 *     without this it would always pass. Only as many turns count as the
 *     solver usually needs and EXTRA_TURNS: each many turns keep the beat,
 *     but cost time here.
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

import { CORNER_FACELETS, EDGE_FACELETS, FACES, type Face, type Frame, type State, applyMoves, view } from "@wodzik/cubecore/core";
import { heldSlot } from "../f2lPatterns/held";
import { type Lost, type ReadF2l, piecesOf, readF2l } from "../f2lPatterns/read";
import { beatMs } from "./pace";
import { type PairSlot, type Span, gapAfter, gapBefore, isStop, rotatedIn, searching } from "./turns";

export { STOP_BEATS, type PairSlot, type Turn, turnsOf } from "./turns";
/** The F2L may take this much longer than its beats. */
export const SLACK = 1.15;
export const EXTRA_TURNS = 6;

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
  rotations?: readonly Span[];
  /** How the cube was held after this many moves (gyroscope); null: not known for sure. */
  gripAt?: (moves: number) => Frame | null;
  /** The solver's own algorithms (insights/f2lAlgs pairText): never turns that achieved nothing. */
  known?: ReadonlySet<string>;
}

/** The slot a piece was in, by its colours and as the cube was held (null: not known). */
export interface InSlot {
  slot: PairSlot;
  held: PairSlot | null;
}
export interface PairGap {
  /** The pair it came before: 2, 3 or 4 (in the order they went in). */
  pair: number;
  /** By its colours. */
  slot: PairSlot;
  /** Where its pieces were when the gap began; null: on top. */
  corner: InSlot | null;
  edge: InSlot | null;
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
/** Turns that achieved nothing, for the text and the drawing. */
export interface LostMoment extends Omit<Lost, "pair" | "from" | "to"> {
  /** The pair it was at: 1 … 4 (in the order they went in). */
  pair: number;
  /** The slot it is about as the cube was held; null: not known. */
  held: PairSlot | null;
  beganHeld: PairSlot | null;
  /** Before the pair's first turn of a side. */
  before: boolean;
  fromMs: number;
  toMs: number;
}
export interface Verdict {
  /** The cross colour down: what slots by their colours are named with. */
  frame: Frame;
  passed: boolean;
  /** What it failed on. */
  why: "asked" | "next" | "stop" | "lost" | "inside" | "slow" | "turns" | null;
  /** Without `looks`. */
  timeMs: number;
  /** Null: this step has no clock. */
  limitMs: number | null;
  turns: number;
  /** What good solutions of the same four pairs take; null: not known for all of them. */
  needed: number | null;
  /** In the order they happened. */
  lost: LostMoment[];
  gaps: PairGap[];
  /** The longest gap between pairs. */
  worst: PairGap | null;
  /** For drawing: each pair from its first to its last turn. */
  pairs: { slots: PairSlot[]; fromMs: number; toMs: number }[];
  /** Stops inside the pairs. To the beat they cost time, but do not fail it. `before`: only the top had been turned. */
  inside: { fromMs: number; waitMs: number; pair: number; before: boolean }[];
  /** Pauses between pairs that are free in this step. */
  looks: { fromMs: number; toMs: number }[];
  /** The pairs help was asked for, and the slots by their colours. */
  asked: { pair: number; slot: PairSlot | null }[];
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

/** How the cube was held after so many moves, where a pair's pieces were, and which of them that hid. */
export function gripsOf(input: Pick<TryInput, "start" | "frame" | "moves" | "gripAt">) {
  const at = (moves: number) => input.gripAt?.(moves) ?? null;
  return {
    at,
    pieces: (moves: number, slot: PairSlot): Pick<PairGap, "slot" | "corner" | "edge" | "hidden"> => {
      const held = at(moves);
      const state = applyMoves(input.start, input.moves.slice(0, moves).map((m) => m.move).join(" "));
      const where = piecesOf(view(state, input.frame), slot);
      const named = (s: PairSlot | null) => s && { slot: s, held: held && heldSlot(s, input.frame, held) };
      return { slot, corner: named(where.corner), edge: named(where.edge), hidden: held && hiddenPieces(state, slot, input.frame, held) };
    },
  };
}

/** `number`: of each unit's first pair. */
export function momentsOf({ turns, pairs, lost }: ReadF2l, number: readonly number[], frame: Frame, grip: (moves: number) => Frame | null, t0: number): LostMoment[] {
  return lost.map(({ pair: k, from, to, ...l }): LostMoment => {
    const held = grip(turns[from].last);
    const side = turns.findIndex((t, i) => i >= pairs[k].first && t.move[0] !== frame.face.U);
    return {
      ...l,
      pair: number[k],
      held: held && heldSlot(l.slot, frame, held),
      beganHeld: held && l.began ? heldSlot(l.began, frame, held) : null,
      before: to < side,
      fromMs: (from > 0 ? turns[from - 1].to : t0) - t0,
      toMs: turns[to].to - t0,
    };
  });
}

/** The pairs that were next when help was asked for. */
export const askedPairs = ({ turns, pairs }: ReadF2l, number: readonly number[], askedAt: readonly number[] = []): Verdict["asked"] =>
  askedAt.map((n) => {
    const k = pairs.findIndex((u) => turns[u.last].last >= n);
    return { pair: number[k] ?? 4, slot: pairs[k]?.slots[0] ?? null };
  });

export function judge(input: TryInput & { askedAt?: readonly number[] }): Verdict {
  const beat = beatMs(input.pace);
  const read = readF2l({ start: input.start, frame: input.frame, moves: input.moves, beat, known: input.known });
  const { turns, pairs: units } = read;
  const t0 = turns[0]?.from ?? 0;
  const timeMs = (turns.at(-1)?.to ?? 0) - t0;
  const rotations = input.rotations ?? [];
  const top = input.frame.face.U;
  const grips = gripsOf(input);

  const between = new Set<number>();
  const gaps: PairGap[] = [];
  /** The number of each unit's first pair. */
  const number: number[] = [];
  let pair = 1;
  units.forEach((u, k) => {
    number.push(pair);
    if (k > 0) {
      for (const i of searching(turns, u, top)) between.add(i);
      const g = gapBefore(turns, u, top, beat, rotations);
      const moves = turns[g.at].last + 1;
      gaps.push({ pair, fromMs: turns[g.at].to - t0, waitMs: g.waitMs, rotationMs: g.rotationMs, stop: isStop(g.waitMs, beat), ...grips.pieces(moves, u.slots[0]) });
    }
    pair += u.slots.length;
  });

  const inside: Verdict["inside"] = [];
  for (let i = 0; i + 1 < turns.length; i++) {
    const { waitMs } = gapAfter(turns, i, beat, rotations);
    if (!between.has(i) && isStop(waitMs, beat)) inside.push({ fromMs: turns[i].to - t0, waitMs, pair: number[Math.max(0, units.findIndex((u) => i <= u.last))], before: false });
  }

  const moments = momentsOf(read, number, input.frame, grips.at, t0);
  const asked = askedPairs(read, number, input.askedAt);

  const spare = rotatedIn(rotations, t0, t0 + timeMs);
  const allowed = (n: number) => n * beat * SLACK + spare;
  const limitMs = allowed(Math.min(turns.length, input.usualTurns + EXTRA_TURNS));
  const worst = gaps.reduce<PairGap | null>((a, g) => (!a || g.waitMs > a.waitMs ? g : a), null);
  const why = asked.length ? "asked" : gaps.some((g) => g.stop) ? "stop" : moments.length ? "lost" : timeMs <= limitMs ? null : timeMs <= allowed(turns.length) ? "turns" : "slow";
  return {
    frame: input.frame,
    passed: why === null,
    why,
    timeMs,
    limitMs,
    turns: turns.length,
    needed: units.length && units.every((u) => u.good) ? units.reduce((a, u) => a + u.good!.turns, 0) : null,
    lost: moments,
    gaps,
    worst,
    pairs: units.map((u) => ({ slots: u.slots, fromMs: turns[u.first].from - t0, toMs: turns[u.last].to - t0 })),
    inside,
    looks: [],
    asked,
  };
}
