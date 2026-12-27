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

import { type Face, type Frame, type State, applyMove, applyMoves, checks, formatMove, invert, parseAlg, simplify, view } from "@wodzik/cubecore/core";
import { goodSolution } from "../f2lPatterns/good";
import { piecesOf } from "../f2lPatterns/read";
import { type PairSlot, moveOf } from "./turns";

export interface WayOut {
  slot: PairSlot;
  tokens: string[];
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
    if (done.length) return c.path.length ? [{ slot: done[0], tokens: c.path }] : [];
    return checks.SLOTS.flatMap((s) => {
      const good = checks.pairSolved(c.v, s) || (!withStuck && stuck(c.v, s)) ? null : goodSolution(c.v, s);
      return good ? [{ slot: s, tokens: joined([...c.path, ...good.tokens]) }] : [];
    });
  });
  const easy = waysFrom(closed.slice(0, LOOKED_AT), false);
  const ways = easy.length ? easy : waysFrom(closed.slice(0, LOOKED_AT_STUCK), true);
  const mine = slot ? ways.filter((w) => w.slot === slot) : [];
  const best = (mine.length ? mine : ways).sort((a, b) => a.tokens.length - b.tokens.length)[0];
  return best ? { ...best, ...piecesOf(v, best.slot) } : null;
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
