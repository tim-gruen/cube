/**
 * An F2L of the "fewer turns" drill, looked at the way a coach does: which
 * pair took the most turns too many, a way that does it in fewer from exactly
 * where the cube was and as it was held, and why that way is shorter.
 *
 * A way is only offered where it is worth learning: at least MIN_SAVED turns
 * fewer AND easier to turn than the easiest reading of the own turns
 * (f2lPatterns/good `clearlyBetter`), or no longer and without turning the
 * whole cube. How fast the solver turned plays no part in any of it.
 *
 * Why it is shorter is said only as far as the two ways show it, counted on
 * the cube: turns taken back, a turn of the whole cube, the moment corner and
 * edge are joined, how often a slot is opened. None of those: nothing is said.
 *
 * Pure.
 */

import { FACELETS, FRAMES, type Frame, type State, applyMove, applyMoves, checks, decodeState, solvedState, view } from "@wodzik/cubecore/core";
import { algEffort } from "../crossCoach/algEffort";
import { clearlyBetter, easiestReading, writtenTurns } from "../f2lPatterns/good";
import { heldSlot, heldTokens } from "../f2lPatterns/held";
import type { Lost } from "../f2lPatterns/read";
import { type RawF2l, read } from "../f2lPatterns/rows";
import { heldAt } from "../insights/f2lFlow";
import type { TrainerAttempt } from "../../types/trainer";
import { type PairSlot, moveOf, rotatedIn } from "../lookahead/turns";

/** Turns a way has to save before the drill stops for it. */
export const MIN_SAVED = 3;
/** What turning the whole cube costs (crossCoach/algEffort). */
const ROTATION = 2;
/** Joined this many turns earlier is worth a word. */
const MIN_JOINED = 2;
/** The usual wait between two turns of a pair; more than this is a stop (insights: F2L waits). */
const STOP_MS = 800;
/** Even turning: close enough for a half turn, too far apart for a slip of the hand (f2lPatterns/read SLIP_MS). */
export const EVEN_MS = 300;
/** Turning the whole cube, where only its moment is known. */
const TURNING_MS = 400;

export interface GoodWay {
  caseId: string | null;
  /** As it is turned, with rotations and wide turns, in the hold of the pair. */
  written: string;
  /** The turns a cube reports for it. */
  tokens: string[];
}
/** The way to recommend from a position seen as held: services/f2lPatterns `goodWay` (it knows the algorithms chosen in the app). */
export type FindWay = (setup: State, slot: PairSlot, own: string[], frame: Frame) => GoodWay | null;

export interface PairRead {
  /** 1 … : its place in this F2L. */
  n: number;
  /** Turns it took. */
  used: number;
  /** The longest stop inside it, ms; 0: none. */
  stopMs: number;
  lost: Lost[];
  /** The whole cube was turned for it. */
  rotated: boolean;
  /** How the cube was held when the pair was next. */
  hold: Frame;
  /** The slot in that hold. */
  slot: PairSlot;
  /** The position when it was next, in that hold. */
  setup: State;
  own: string[];
  way: GoodWay | null;
  /** The way is worth stopping for. */
  worth: boolean;
}

/** An F2L of the drill, or some of its pairs, as something to read. Null: not kept well enough. */
export function rawOfDrill(a: TrainerAttempt): RawF2l | null {
  if (!a.caseState || !a.frameId || !a.moves.length) return null;
  const start = decodeState(a.caseState);
  const frame = FRAMES[a.frameId];
  if (!start || !frame) return null;
  const rotations = (a.rotations ?? []).flatMap((r) => {
    if (r.of) return [];
    const [from, to] = [a.moves[r.after - 1]?.relativeMs, a.moves[r.after]?.relativeMs];
    return from === undefined || to === undefined ? [] : [{ fromMs: from, toMs: Math.min(to, from + TURNING_MS) }];
  });
  return { id: a.id, at: a.endedAt, src: "solve", pace: null, start, frame, moves: a.moves, crossMs: null, rotations, grip: (i) => heldAt(a, i) };
}

export function readPairs(raw: RawF2l, findWay: FindWay, known?: ReadonlySet<string>): PairRead[] {
  // read as if turned evenly: two slow quarters are one turn as two fast ones are, and a way is as good at any speed
  const { turns, pairs, lost } = read({ ...raw, moves: raw.moves.map((m, i) => ({ ...m, relativeMs: i * EVEN_MS })), rotations: [] }, known);
  return pairs.flatMap((p, k): PairRead[] => {
    if (p.slots.length > 1) return [];
    const begin = p.first > 0 ? turns[p.first - 1].last + 1 : 0;
    // as it was in the hands before the cube was turned for this pair: that turn is what a better way can save
    const before = raw.grip(Math.max(0, begin - 1));
    const during = raw.grip(turns[p.last].last);
    const known = before !== null && heldSlot(p.slots[0], raw.frame, before) !== null;
    const hold = known ? before : raw.frame;
    const slot = heldSlot(p.slots[0], raw.frame, hold)!;
    const rotated = known && during !== null && during.face.D === before.face.D && during.face.F !== before.face.F;
    const setup = view(applyMoves(raw.start, raw.moves.slice(0, begin).map((m) => m.move).join(" ")), hold);
    const own = heldTokens(p.tokens, raw.frame, hold);
    const way = findWay(setup, slot, own, hold);
    let stopMs = 0;
    for (let i = p.first; i < p.last; i++) {
      const [from, to] = [raw.moves[turns[i].last].relativeMs, raw.moves[turns[i].last + 1].relativeMs];
      const waitMs = to - from - rotatedIn(raw.rotations, from, to);
      if (waitMs >= STOP_MS) stopMs = Math.max(stopMs, waitMs);
    }
    return [{ n: k + 1, used: p.used, stopMs, lost: lost.filter((l) => l.pair === k), rotated, hold, slot, setup, own, way, worth: way !== null && worthIt(way, own, rotated) }];
  });
}

const turnsWholeCube = (written: string) => /(^|\s)[xyzdu]/.test(written);
export function worthIt(way: GoodWay, own: readonly string[], rotated: boolean): boolean {
  // the cube may report fewer turns than are to be made (B f is one half turn of B to it)
  const saved = own.length - Math.max(way.tokens.length, writtenTurns(way.written));
  const good = { caseId: way.caseId, tokens: way.tokens, turns: way.tokens.length, written: way.written };
  if (saved >= MIN_SAVED && clearlyBetter(good, own)) return true;
  return rotated && saved >= 0 && !turnsWholeCube(way.written) && algEffort(way.written) <= easiestReading(own) + ROTATION;
}

/** The one pair to work on: where most turns are to be won. Null: every pair went well enough. */
export function mostWasteful(pairs: readonly PairRead[]): PairRead | null {
  const won = (p: PairRead) => p.used - p.way!.tokens.length + (p.rotated && !turnsWholeCube(p.way!.written) ? ROTATION : 0);
  return pairs.filter((p) => p.worth).sort((a, b) => won(b) - won(a))[0] ?? null;
}

/** The pair to take next when asked for help: the one with the fewest turns. */
export function easiestPair(v: State, frame: Frame, findWay: FindWay): GoodWay | null {
  if (!checks.crossSolved(v)) return null;
  const ways = checks.SLOTS.filter((s) => !checks.pairSolved(v, s)).flatMap((s) => findWay(v, s, [], frame) ?? []);
  return ways.sort((a, b) => a.tokens.length - b.tokens.length)[0] ?? null;
}

// ─── why ───

const centre = (face: string) => FACELETS.find((f) => f.face === face && f.pos.filter((x) => x === 0).length === 2)!.index;
const CENTRE = { F: centre("F"), D: centre("D") };
/** Where each home sticker of a pair sits when it is done: the corner's three (bottom first) and the edge's two. */
const homes = new Map<string, [d: number, a: number, b: number, a2: number, b2: number]>();
/** The stickers' own numbers: they stay when the cube is seen from another side, so the centres say which are at home here. */
function homesOf(v: State, slot: PairSlot) {
  const key = `${v[CENTRE.F]}${v[CENTRE.D]}${slot}`;
  let h = homes.get(key);
  if (!h) {
    const solved = Object.values(FRAMES).map((f) => view(solvedState(), f)).find((s) => s[CENTRE.F] === v[CENTRE.F] && s[CENTRE.D] === v[CENTRE.D])!;
    const [x, z] = [slot[1] === "R" ? 1 : -1, slot[0] === "F" ? 1 : -1];
    const at = (y: number, face: string) => FACELETS.find((f) => f.pos[0] === x && f.pos[1] === y && f.pos[2] === z && f.face === face)!.index;
    h = [at(-1, "D"), at(-1, slot[0]), at(-1, slot[1]), at(0, slot[0]), at(0, slot[1])].map((i) => solved[i]) as [number, number, number, number, number];
    homes.set(key, h);
  }
  return h;
}
const same = (a: readonly number[], b: readonly number[]) => a.every((x, i) => x === b[i]);
/** Corner and edge of the pair sit together as they do when it is done, wherever that is. */
export function joined(v: State, slot: PairSlot): boolean {
  const [d, a, b, a2, b2] = homesOf(v, slot).map((home) => FACELETS[v.indexOf(home)]);
  return same(a.normal, a2.normal) && same(b.normal, b2.normal) && same(a2.pos, a.pos.map((x, i) => x - d.normal[i]));
}
/** After how many turns the two are joined for good. */
export function joinedAfter(v: State, slot: PairSlot, tokens: readonly string[]): number {
  let s = v;
  let since = joined(s, slot) ? 0 : tokens.length;
  tokens.forEach((t, i) => {
    s = applyMove(s, moveOf(t));
    if (!joined(s, slot)) since = tokens.length;
    else if (since > i + 1) since = i + 1;
  });
  return since;
}
/** How often a slot is opened: the cross leaves its place. */
export function opened(v: State, tokens: readonly string[]): number {
  let s = v;
  let n = 0;
  let closed = checks.crossSolved(s);
  for (const t of tokens) {
    s = applyMove(s, moveOf(t));
    const now = checks.crossSolved(s);
    if (closed && !now) n++;
    closed = now;
  }
  return n;
}

const TIMES = ["", "once", "twice", "three times", "four times", "five times", "six times"];
const times = (n: number) => TIMES[n] ?? `${n} times`;
const turnsText = (n: number) => `${n} ${n === 1 ? "turn" : "turns"}`;

/** Why the way is shorter, in one sentence; null: the two do not show it. */
export function whyShorter(p: Pick<PairRead, "setup" | "slot" | "own" | "lost" | "rotated"> & { way: GoodWay }): string | null {
  const { setup, slot, own, way } = p;
  const still = p.rotated && !turnsWholeCube(way.written) ? "You do not have to turn the whole cube for it." : null;
  // hardly fewer turns: that is all there is to win
  if (still && own.length - way.tokens.length < MIN_SAVED) return still;
  const lost = p.lost.reduce((a, l) => a + l.turns, 0);
  if (lost >= 2) {
    const most = p.lost.reduce((a, l) => (l.turns > a.turns ? l : a));
    if (most.kind === "undone" || most.kind === "to-and-fro") return `${most.turns} of your turns only took each other back.`;
    if (most.kind === "wrong") return `Yours went in wrong first, and that cost ${turnsText(most.turns)}.`;
    return `${most.turns} of your turns brought the pair no closer.`;
  }
  const [mine, his] = [joinedAfter(setup, slot, own), joinedAfter(setup, slot, way.tokens)];
  // joined only by the last turn: there is no moment to see
  if (his < way.tokens.length && mine - his >= MIN_JOINED) return his === 0 ? "Corner and edge are joined already. You took them apart first." : `Corner and edge are joined after ${turnsText(his)}. Yours took ${mine}.`;
  const [a, b] = [opened(setup, own), opened(setup, way.tokens)];
  return b > 0 && a > b ? `It opens a slot ${times(b)}. You did it ${times(a)}.` : still;
}

const ORDER = ["First", "Second", "Third", "Last"];
/** "Second pair": its place, as long as there is more than one. */
export const pairName = (n: number, of: number): string => (of < 2 ? "This pair" : n === of ? "Last pair" : `${ORDER[n - 1]} pair`);
