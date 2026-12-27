/**
 * The way out for someone who is lost in the middle of an F2L: from exactly
 * where the cube is, also with a slot still open, to one more finished pair.
 * It is the way a person would take: close what is open, then the usual
 * algorithm of the easiest pair (f2lPatterns/good).
 *
 * `advance` keeps it true while it is turned: a right turn makes it shorter,
 * a wrong one puts the turn that takes it back in front.
 *
 * Pure. States are seen with the cross down, letters too.
 */

import { FRAMES, type Face, type Frame, type State, SequenceTracker, applyMove, applyMoves, checks, formatMove, invert, parseAlg, simplify, solvedState, view } from "@wodzik/cubecore/core";
import { goodSolution, joinWritten } from "../f2lPatterns/good";
import { piecesOf } from "../f2lPatterns/read";
import { type PairSlot, moveOf } from "./turns";

export interface WayOut {
  slot: PairSlot;
  /** As the cube reports them. */
  tokens: string[];
  /** The same as a person turns them, with two-layer turns ("U f R f'"); null: as reported, or the whole cube is turned in it. */
  written: string | null;
  /** Which slot its pieces are in now; null: on top. */
  corner: PairSlot | null;
  edge: PairSlot | null;
}

const TURNS = ["R", "L", "F", "B", "U", "D"].flatMap((f) => [f, `${f}'`, `${f}2`]);
/** So many turns from a closed position at most: every F2L algorithm has one within three. */
const DEPTH = 3;
/** Closed positions looked at, the nearest first. */
const LOOKED_AT = 8;
/** … when every pair has a piece stuck in another slot: each takes a search of its own, and the hands are waiting. */
const LOOKED_AT_STUCK = 2;

const joined = (tokens: readonly string[]) => simplify(parseAlg(tokens.join(" "))).map(formatMove);

/**
 * `had`: the pairs that were in (one may just be out). `slot`: this pair, if
 * it can be; else the one with the fewest turns. `undo`: turns that lead back
 * to a closed position, for when none is near. Null: nothing found.
 */
export function wayOut(v: State, had: readonly PairSlot[], slot?: PairSlot | null, undo: readonly string[] = []): WayOut | null {
  let layer: { v: State; path: string[] }[] = [{ v, path: [] }];
  const seen = new Set([v.join()]);
  const closed: typeof layer = [];
  const isClosed = (s: State) => checks.crossSolved(s) && had.every((h) => checks.pairSolved(s, h));
  for (let d = 0; ; d++) {
    closed.push(...layer.filter((x) => isClosed(x.v)));
    // from a closed position there is nothing to close
    if (d === DEPTH || (d === 0 && closed.length)) break;
    layer = layer.flatMap((x) =>
      TURNS.flatMap((t) => {
        if (x.path.at(-1)?.[0] === t[0]) return [];
        const next = applyMove(x.v, moveOf(t));
        const key = next.join();
        if (seen.has(key)) return [];
        seen.add(key);
        return [{ v: next, path: [...x.path, t] }];
      })
    );
  }
  if (!closed.length && undo.length) {
    const back = applyMoves(v, undo.join(" "));
    if (isClosed(back)) closed.push({ v: back, path: [...undo] });
  }
  const stuck = (s: State, slot: PairSlot) => Object.values(piecesOf(s, slot)).some((at) => at && at !== slot);
  const waysFrom = (from: typeof layer, withStuck: boolean) => from.flatMap((c) => {
    const done = checks.solvedPairs(c.v).filter((s) => !had.includes(s));
    if (done.length) return c.path.length ? [{ slot: done[0], tokens: c.path, written: null }] : [];
    return checks.SLOTS.flatMap((s) => {
      const good = checks.pairSolved(c.v, s) || (!withStuck && stuck(c.v, s)) ? null : goodSolution(c.v, s);
      return good ? [{ slot: s, tokens: joined([...c.path, ...good.tokens]), written: asTurned([...c.path, good.written]) }] : [];
    });
  });
  const easy = waysFrom(closed.slice(0, LOOKED_AT), false);
  const ways = easy.length ? easy : waysFrom(closed.slice(0, LOOKED_AT_STUCK), true);
  const mine = slot ? ways.filter((w) => w.slot === slot) : [];
  const best = (mine.length ? mine : ways).sort((a, b) => a.tokens.length - b.tokens.length)[0];
  return best ? { ...best, ...piecesOf(v, best.slot) } : null;
}

/** Worth writing so: with a two-layer turn, and nothing in it that the cube does not report (a turn of the whole cube) or reports as two (a slice). */
function asTurned(parts: readonly string[]): string | null {
  const written = joinWritten(parts);
  return /[rlfbud]/.test(written) && !/[xyzMES]/.test(written) ? written : null;
}

export interface InHand {
  /** The next turn first. */
  tokens: string[];
  /** How the cube is held for it, and was for the turn before it. */
  held: Frame;
  before: Frame;
}
/**
 * What is left of the way, as the hands turn it: after an f the R is another
 * side of the cube, and with the letters of the cube it would be a U. `held`:
 * the hold the way was begun in, with the cross down. Null: the way is written
 * with turns of one side only, or the hands are somewhere it does not go.
 */
export function inHand(way: Pick<WayOut, "written">, left: readonly string[], cross: Frame, held: Frame): InHand | null {
  if (!way.written) return null;
  const { steps, written, frames } = new SequenceTracker(way.written, solvedState());
  const words = written.map(formatMove);
  /** The letter in this hand for a side as the way calls it. */
  const mine = new Map((Object.keys(held.face) as Face[]).map((f) => [held.face[f], f]));
  const sideOf = (f: Face) => mine.get(cross.face[f])!;
  const letter = (t: string) => (t[0] === t[0].toLowerCase() ? sideOf(t[0].toUpperCase() as Face).toLowerCase() : sideOf(t[0] as Face)) + t.slice(1);
  const frameAt = (k: number): Frame => {
    // where each side of the hand is on the cube: the same turn of the core for both holds
    const at = (f: Face) => cross.face[frames[k].face[(Object.keys(held.face) as Face[]).find((x) => sideOf(x) === f)!]];
    return FRAMES.find((g) => g.face.U === at("U") && g.face.F === at("F"))!;
  };
  // wrong turns first: they are taken back as the cube is held now
  for (let wrong = 0; wrong <= left.length; wrong++) {
    const rest = left.slice(wrong).join(" ");
    if (!rest) return null;
    for (let k = 0; k < words.length; k++) {
      const from = steps.findIndex((s) => s.token === k);
      const after = steps.slice(from + 1).map((s) => s.move);
      const { move } = steps[from];
      for (const quarter of [null, 1, -1] as const) {
        if (quarter && move.amount !== 2) continue;
        if (simplify([quarter ? { family: move.family, amount: quarter } : move, ...after]).map(formatMove).join(" ") !== rest) continue;
        // (halfway through an f2 the core is halfway round: only the turn itself is said, which is the same)
        const hold = frameAt(k);
        const back = left.slice(0, wrong).map((t) => (Object.keys(hold.face) as Face[]).find((f) => hold.face[f] === cross.face[t[0] as Face])! + t.slice(1));
        const next = quarter ? words[k][0] + (quarter > 0 ? "" : "'") : words[k];
        return { tokens: [...back, ...[next, ...words.slice(k + 1)].map(letter)], held: hold, before: frameAt(Math.max(0, k - 1)) };
      }
    }
  }
  return null;
}

/** The same where the hands may have turned the whole cube since: `grip`: how it is held as far as is known. `from`: the hold the way was begun in, to be given next time. */
export function followHand(way: Pick<WayOut, "written">, left: readonly string[], cross: Frame, from: Frame, grip: Frame | null): { hand: InHand | null; from: Frame } {
  const hand = inHand(way, left, cross, from);
  // (what the core does with a turn is known a moment after the turn)
  if (!hand || !grip || grip.id === hand.held.id || grip.id === hand.before.id) return { hand, from };
  for (const f of FRAMES) {
    if (f.face.D !== cross.face.D) continue;
    const other = inHand(way, left, cross, f);
    if (other?.held.id === grip.id) return { hand: other, from: f };
  }
  return { hand, from };
}

/** What is left of the way after one more quarter turn of the cube. */
export const advance = (tokens: readonly string[], turned: string): string[] => joined([...invert(parseAlg(turned)).map(formatMove), ...tokens]);

/** Where a running try is: read again after every turn, so that the page knows when a pair is in and help knows what was in. */
export interface Standing {
  /** With the cross down. */
  v: State;
  /** The pairs in at the last closed position. */
  had: PairSlot[];
  /** The last turn put a pair in, and nothing was turned since. */
  justIn: boolean;
  /** Back to that position. */
  undo: string[];
}
/** The cube's own turns with the cross down. */
export function crossTurns(frame: Frame, moves: readonly { move: string }[]): string[] {
  const letter = new Map((Object.keys(frame.face) as Face[]).map((f) => [frame.face[f], f]));
  return moves.map((m) => letter.get(m.move[0] as Face)! + m.move.slice(1));
}
/** `moves`: as the cube names them, with nothing of the asking in them. */
export function standing(start: State, frame: Frame, moves: readonly { move: string }[]): Standing {
  const seen = crossTurns(frame, moves);
  let v = view(start, frame);
  let had = checks.solvedPairs(v) as PairSlot[];
  let at = 0;
  let justIn = false;
  seen.forEach((m, i) => {
    v = applyMove(v, moveOf(m));
    justIn = false;
    if (!checks.crossSolved(v)) return;
    const now = checks.solvedPairs(v) as PairSlot[];
    // through a closed position on the way (a pair out for a turn or two): that is no place to have been
    if (now.length < had.length && i + 1 < seen.length) return;
    justIn = now.length > had.length;
    had = now;
    at = i + 1;
  });
  const since = seen.slice(at).join(" ");
  return { v, had, justIn, undo: since ? simplify(invert(parseAlg(since))).map(formatMove) : [] };
}
