/**
 * "Where is your next pair?", answered with the cube and not with a mouse:
 * before a pair is turned the slot of the one AFTER it is lifted, one quarter
 * turn of a side up and straight back down (R R' for the front right one).
 *
 * Why this sign (tried against two others, docs/coach/03-advice.md):
 * - it says which pair by itself. Of a side's two ways round each lifts
 *   another slot, so the eight there-and-backs name the four slots, and they
 *   do so by the cube's own colours: how the cube is held does not matter, and
 *   no gyroscope is needed;
 * - it points at the place, there is nothing to translate;
 * - it leaves the cube as it was. No solution holds it: a turn and its undoing
 *   side by side are two turns for nothing;
 * - the sides are what the hands are on.
 *
 * What it then proves. Naming a slot is cheap, so the naming counts for
 * nothing; what counts is what follows (`evidence`). The shown pair was had
 * when it is the next one that goes in, without help, and without a new search
 * where only turning was left: after the pair behind it has been shown too, or
 * before the last pair, where nothing else is to be found. A search hidden in
 * the free pause, before the next showing, is not seen: so "had" is at most
 * a little too kind, "not had" is sure.
 *
 * Pure.
 */

import { type Frame, type State, applyMove, checks, view } from "@wodzik/cubecore/core";
import { type PairSlot, type Span, type Turn, moveOf, rotatedIn } from "./turns";
import { TRIES } from "./steps";
import { crossTurns } from "./wayOut";

/** Which slot a quarter turn lifts (letters with the cross down). */
export const LIFTS: Readonly<Record<string, PairSlot>> = { R: "FR", "F'": "FR", "R'": "BR", B: "BR", "L'": "FL", F: "FL", L: "BL", "B'": "BL" };
/** There and back; slower, it is somebody thinking with a turn half made. */
export const LIFT_MS = 1500;
/** Where only turning is left, this much more than an own turn is looking again. A rule of thumb. */
export const AGAIN_MS = 1000;

/** `at`: after so many of the turns kept. `ms`: when it was back down, on the clock of the turns. */
export interface Shown {
  at: number;
  slot: PairSlot;
  ms: number;
}
const inverse = (m: string) => (m.endsWith("'") ? m[0] : `${m[0]}'`);

/** Takes the showing out of the turns. Only between pairs: inside one a turn taken back is what it always was. */
export function withoutShowing<T extends { move: string; relativeMs: number }>(moves: readonly T[], start: State, frame: Frame): { moves: T[]; kept: number[]; shown: Shown[] } {
  const seen = crossTurns(frame, moves);
  const kept: number[] = [];
  const shown: Shown[] = [];
  let v = view(start, frame);
  let had = checks.solvedPairs(v).length;
  let between = true;
  for (let i = 0; i < moves.length; i++) {
    const slot = LIFTS[seen[i]];
    if (between && slot && seen[i + 1] === inverse(seen[i]) && moves[i + 1].relativeMs - moves[i].relativeMs <= LIFT_MS && !checks.pairSolved(v, slot)) {
      shown.push({ at: kept.length, slot, ms: moves[++i].relativeMs });
      continue;
    }
    kept.push(i);
    v = applyMove(v, moveOf(seen[i]));
    if (seen[i][0] !== "U") between = false;
    const now = checks.crossSolved(v) ? checks.solvedPairs(v).length : 0;
    if (now > had) {
      had = now;
      between = true;
    }
  }
  return { moves: kept.map((i) => moves[i]), kept, shown };
}

/** Two sets in which it was asked for and never done: it is not asked for any more. */
export const UNUSED = 2 * TRIES;
/** `tries`: newest first; `shown` is there, if empty, where it was asked for. */
export function neverShows(tries: readonly { shown?: readonly unknown[] }[]): boolean {
  const asked = tries.filter((t) => t.shown).slice(0, UNUSED);
  return asked.length === UNUSED && asked.every((t) => !t.shown!.length);
}

export interface Evidence {
  slot: PairSlot;
  /** The place in the order it was meant for: 2, 3, 4. */
  pair: number;
  had: boolean;
  /** Not had: another one went in, it was looked for again, help was asked for. */
  why: "other" | "again" | "asked" | null;
  /** What went in instead. */
  took: PairSlot | null;
}
export interface EvidenceInput {
  turns: readonly Turn[];
  /** The pairs in order (f2lPatterns/read). */
  pairs: readonly { slots: readonly PairSlot[]; first: number; last: number }[];
  shown: readonly Shown[];
  askedAt?: readonly number[];
  rotations?: readonly Span[];
  /** ms between two turns of this solver. */
  ownMs: number;
}
export function evidence({ turns, pairs, shown, askedAt = [], rotations = [], ownMs }: EvidenceInput): Evidence[] {
  /** Raw turns made when pair k was in. */
  const end = (k: number) => (k < 0 ? 0 : turns[pairs[k].last].last + 1);
  /** The last word on the pair after k, said before k's own first turn of a side. */
  const said = (k: number) => shown.filter((s) => s.at >= end(k - 1) && s.at < end(k) && !pairs[k].slots.includes(s.slot)).at(-1);
  const out: Evidence[] = [];
  let n = 1;
  pairs.forEach((p, k) => {
    n += p.slots.length;
    const next = pairs[k + 1];
    if (!next) return;
    const last = k + 2 === pairs.length;
    const s = said(k);
    // the last one needs no showing: which it is is plain, only having found it counts
    const slot = s?.slot ?? (last && shown.length && next.slots.length === 1 ? next.slots[0] : null);
    if (!slot) return;
    const e = { slot, pair: n };
    if (!next.slots.includes(slot)) return out.push({ ...e, had: false, why: "other", took: next.slots[0] });
    if (askedAt.some((a) => a >= end(k) && a < end(k + 1))) return out.push({ ...e, had: false, why: "asked", took: null });
    // from where on nothing was left but to turn it
    const after = shown.filter((x) => x.at >= end(k) && x.at < end(k + 1)).at(-1);
    const from = after ? { ms: after.ms, turn: turns.findIndex((t) => t.last >= after.at) } : last ? { ms: turns[p.last].to, turn: next.first } : null;
    const wait = from ? turns[from.turn].from - from.ms - ownMs - rotatedIn(rotations, from.ms, turns[from.turn].from) : 0;
    const again = wait > AGAIN_MS;
    out.push({ ...e, had: !again, why: again ? "again" : null, took: null });
  });
  return out;
}
export const hadOf = (es: readonly Evidence[]) => ({ had: es.filter((e) => e.had).length, n: es.length });
