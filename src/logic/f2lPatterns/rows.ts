/**
 * One F2L as a few hundred bytes: what the patterns over many tries need of
 * each pair (patterns.ts). The same from a try of the lookahead drill and
 * from a timed solve, but never thrown together where that would mislead: in
 * the drill a wait is measured against its beat, in a solve against STOP_MS.
 *
 * Made from the raw records each time (cached by services/f2lPatterns), so
 * nothing about how attempts and solves are stored depends on it.
 *
 * Pure.
 */

import { type Face, FRAMES, type Frame, type State, applyMoves, checks, decodeState, parseAlg, solvedState, unreframe, view } from "@wodzik/cubecore/core";
import { pairText } from "../insights/f2lAlgs";
import { heldAt } from "../insights/f2lFlow";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import { STAGES_VERSION } from "../stageDetection/lastLayerShared";
import { type PairSlot, type Span, type TimedMove, gapAfter, gapBefore, isStop, rotatedIn, searching } from "../lookahead/turns";
import { beatMs } from "../lookahead/pace";
import { ownTurnMs } from "../lookahead/free";
import { type Shown, evidence } from "../lookahead/shown";
import type { StageBoundary } from "../stageDetection/types";
import { frameForBottom } from "../trainerCatalog";
import type { SolveRecord } from "../../types/solve";
import type { TrainerAttempt } from "../../types/trainer";
import { type Choice, choiceOf } from "../example/choice";
import { clearlyBetter, goodSolution } from "./good";
import { heldSlot, heldTokens } from "./held";
import { type LostKind, type ReadF2l, SLIP_MS, piecesOf, readF2l } from "./read";

/** Not having a pair that was shown costs at least about this many turns of looking. */
const NOT_HAD_TURNS = 4;
/** The first turns of a pair, as the coach has it (coach/rows). */
const START_TURNS = 2;
/** Raise it when a row says something else: kept rows are read again. */
export const ROW_VERSION = `11.${STAGES_VERSION}`;
/** In a timed solve a turn has about this long. */
export const FREE_BEAT_MS = 200;
/** A wait before a pair of a timed solve from this on counts as a stop. */
export const STOP_MS = 800;
/** Turning the whole cube, where only its moment is known. */
const ROTATION_MS = 400;

export type Source = "drill" | "solve";
/** Where a piece was when its pair was next: on top, in its own slot, in another one. */
export type Place = "top" | "own" | "other";

export interface PairRow {
  /** 1 … 4: its place in the order. */
  n: number;
  /** The slot by its colours (cross frame: green in front for white down). */
  slot: PairSlot;
  /** The slot as the cube was held while the pair had to be found; null: not known. */
  held: PairSlot | null;
  /** … and while it went in. */
  into: PairSlot | null;
  /** The wait before it, in turns the beat had room for; null: the drill's first pair has none. */
  wait: number | null;
  stop: boolean;
  /** Turns that achieved nothing, and of what kind. */
  lost: number;
  kinds: LostKind[];
  /** Of `lost`: those begun when the pair was already under way. The way was not known, rather than the pair not found. */
  lostInside: number;
  used: number;
  /** Turns a good solution takes, the own one if no other is clearly better; null: not known (two pairs at once). */
  good: number | null;
  /** Turns of the way recommended for it, whatever the own one is; null: as `good`. */
  ideal: number | null;
  /** "F2L 25"; null: a piece was stuck in another slot. */
  caseId: string | null;
  /** How it was solved, as one text (insights/f2lAlgs pairText): the same way twice is the same text. */
  way: string;
  corner: Place;
  edge: Place;
  /** A piece was in the slot at the back left as held; null: not known. */
  hidden: boolean | null;
  /** The whole cube was turned just before it. */
  turned: boolean;
  /** The longest stop once it was under way: after how many of its turns, and how much longer than a turn may take; null: none, or its turns do not say (some achieved nothing). */
  halt: { after: number; ms: number } | null;
  /** A pair clearly easier than others was there: whether it was taken. Null: none was, or the pairs cannot be told apart. */
  choice: Choice | null;
  /** Shown before its turn came (lookahead/shown): whether it was had then. Asked, not concluded: it goes before `stop` and `lost`. */
  had?: boolean;
}
export interface F2lRow {
  id: string;
  at: number;
  src: Source;
  /** The drill's beat; null: a timed solve, or a try without a beat. */
  pace: number | null;
  pairs: PairRow[];
  /** Turns of the whole F2L. */
  used: number;
  /** What good solutions of the same pairs take; null: not known for one of them. */
  good: number | null;
}

/** An F2L taken out of a record: what readF2l and the rows need. */
export interface RawF2l {
  id: string;
  at: number;
  src: Source;
  pace: number | null;
  start: State;
  frame: Frame;
  moves: TimedMove[];
  /** When the cross was done (a timed solve): the first pair's wait begins there. */
  crossMs: number | null;
  rotations: Span[];
  /** The cube's grip before move i; null: not known. */
  grip: (i: number) => Frame | null;
  /** A try without a beat in which pairs were shown: `pace` is the solver's own then. */
  shown?: readonly Shown[];
  askedAt?: readonly number[];
}

/** Spans for rotations of which only the moment is kept. What a two-layer turn did to the core is no rotation. */
export function spansAround(moves: readonly TimedMove[], rotations: readonly { after: number; of?: number }[]): Span[] {
  return rotations.flatMap((r) => {
    if (r.of) return [];
    const from = moves[r.after - 1]?.relativeMs;
    const to = moves[r.after]?.relativeMs;
    return from === undefined || to === undefined ? [] : [{ fromMs: from, toMs: Math.min(to, from + ROTATION_MS) }];
  });
}

/** The cross is down in more than half of an F2L's turns, or what was recorded of the hold is wrong: then nothing is read from it. */
function crossDown(a: TrainerAttempt, frame: Frame): boolean {
  if (a.startRotation === undefined) return false;
  const down = a.moves.filter((_, i) => heldAt(a, i)?.face.D === frame.face.D).length;
  return down * 2 > a.moves.length;
}

export function rawOfAttempt(a: TrainerAttempt): RawF2l | null {
  if (a.type !== "lookahead" || !a.caseState || !(a.pace || a.shown?.length) || !a.moves.length) return null;
  const start = decodeState(a.caseState);
  const frame = a.frameId ? FRAMES[a.frameId] : frameForBottom(a.face);
  if (!start || !frame) return null;
  const known = crossDown(a, frame);
  const pace = a.pace ?? 60_000 / ownTurnMs({ start, frame, moves: a.moves });
  return { ...(a.shown?.length ? { shown: a.shown, askedAt: a.askedAt } : {}), id: a.id, at: a.endedAt, src: "drill", pace, start, frame, moves: a.moves, crossMs: null, rotations: known ? spansAround(a.moves, a.rotations ?? []) : [], grip: (i) => (known ? heldAt(a, i) : null) };
}

/** `spans`: the solve's rotations with their durations, where its track is known. */
export function rawOfSolve(rec: SolveRecord, boundaries: readonly StageBoundary[], spans?: readonly Span[] | null): RawF2l | null {
  const cross = boundaries.find((b) => b.stage === "cross");
  const end = boundaries.find((b) => b.stage === "f2l-4");
  if (!cross?.detail || !end || end.moveIndex <= cross.moveIndex) return null;
  const from = cross.moveIndex + 1;
  const moves = rec.moves.slice(from, end.moveIndex + 1);
  const start = applyMoves(applyMoves(solvedState(), parseAlg(rec.scramble)), rec.moves.slice(0, from).map((m) => m.move).join(" "));
  const crossMs = from > 0 ? rec.moves[from - 1].relativeMs : 0;
  return {
    id: rec.id,
    at: rec.endedAt,
    src: "solve",
    pace: null,
    start,
    frame: frameForBottom(cross.detail as Face),
    moves,
    crossMs,
    rotations: [...(spans ?? spansAround(rec.moves, rec.rotations ?? []))],
    grip: (i) => heldAt(rec, i + from),
  };
}

export const read = (raw: RawF2l, known?: ReadonlySet<string>): ReadF2l => readF2l({ ...raw, beat: beatOf(raw), known, ...(raw.pace === null ? { slipMs: SLIP_MS } : {}) });
const beatOf = (raw: RawF2l) => (raw.pace === null ? FREE_BEAT_MS : beatMs(raw.pace));

/** Null: no whole F2L (every pair in at the end), or nothing to read. */
export function rowOf(raw: RawF2l, known?: ReadonlySet<string>): F2lRow | null {
  const beat = beatOf(raw);
  const { turns, views, pairs, lost } = read(raw, known);
  if (!pairs.length || !checks.f2lSolved(views.at(-1)!)) return null;
  const top = raw.frame.face.U;
  /** Raw moves made before turn i. */
  const movesTo = (i: number) => (i > 0 ? turns[i - 1].last + 1 : 0);
  const rows = pairs.map((p, k): PairRow => {
    const slot = p.slots[0];
    let waitMs: number | null = null;
    let turned = false;
    if (k > 0) {
      waitMs = gapBefore(turns, p, top, beat, raw.rotations).waitMs;
      // in any gap of the search, not only in the longest one
      turned = searching(turns, p, top).some((i) => gapAfter(turns, i, beat, raw.rotations).rotationMs > 0);
    } else if (raw.crossMs !== null) waitMs = Math.max(0, turns[p.first].from - raw.crossMs - beat);
    const begin = movesTo(p.first);
    // before a rotation that ended the wait: it is what the eyes had while looking
    const looking = raw.grip(Math.max(0, begin - 1));
    const working = raw.grip(movesTo(p.last));
    const into = working?.face.D === raw.frame.face.D ? working : null;
    const at = piecesOf(views[begin], slot);
    const place = (s: PairSlot | null): Place => (s === null ? "top" : s === slot ? "own" : "other");
    const knownGrip = looking !== null && looking.face.D === raw.frame.face.D;
    const mine = lost.filter((l) => l.pair === k);
    // turns of the top alone are still looking (`searching`), that wait is the one before it
    const from = p.first + searching(turns, p, top).length - 1;
    let halt: PairRow["halt"] = null;
    if (!mine.length)
      for (let i = from; i < p.last; i++) {
        const ms = Math.round(turns[i + 1].from - turns[i].to - rotatedIn(raw.rotations, turns[i].to, turns[i + 1].from) - (raw.src === "drill" ? beat : TURN_ALLOWANCE_MS));
        if (ms > (halt?.ms ?? 0)) halt = { after: i - p.first + 1, ms };
      }
    const own = p.used - mine.reduce((a, l) => a + l.turns, 0);
    const end = turns[p.last].last + 1;
    // the way recommended is the one for the slot as it was held: one for a front slot is no measure for the same pair at the back
    const good = p.good && into && into !== raw.frame ? goodSolution(view(unreframe(views[begin], raw.frame), into), heldSlot(slot, raw.frame, into)!) ?? p.good : p.good;
    return {
      n: p.n,
      slot,
      held: looking && heldSlot(slot, raw.frame, looking),
      into: working && heldSlot(slot, raw.frame, working),
      wait: waitMs === null ? null : waitMs / beat,
      stop: waitMs !== null && (raw.src === "drill" ? isStop(waitMs, beat) : waitMs + beat >= STOP_MS),
      lost: mine.reduce((a, l) => a + l.turns, 0),
      kinds: [...new Set(mine.map((l) => l.kind))],
      lostInside: mine.reduce((a, l) => a + (l.from - p.first > START_TURNS ? l.turns : 0), 0),
      used: p.used,
      // an own way that is not clearly worse is a good one
      good: good && (clearlyBetter(good, good === p.good ? p.tokens : heldTokens(p.tokens, raw.frame, into!)) ? good.turns : Math.max(good.turns, own)),
      ideal: good?.turns ?? null,
      caseId: p.good?.caseId ?? null,
      way: pairText(p.tokens),
      corner: place(at.corner),
      edge: place(at.edge),
      hidden: knownGrip ? [at.corner, at.edge].some((s) => s && heldSlot(s, raw.frame, looking) === "BL") : null,
      turned,
      halt,
      choice: p.slots.length === 1 ? choiceOf(views[begin], slot, own, views[end], raw.frame, knownGrip ? looking : null) : null,
    };
  });
  // looking was free there: only what was shown says anything about the looking, and the rest is left out of it
  if (raw.shown) {
    const es = evidence({ turns, pairs, shown: raw.shown, askedAt: raw.askedAt, rotations: raw.rotations, ownMs: beat });
    for (const r of rows) {
      const mine = es.filter((e) => e.slot === r.slot);
      const had = mine.every((e) => e.had);
      if (mine.length) Object.assign(r, { had, stop: !had, wait: had ? 0 : Math.max(r.wait ?? 0, NOT_HAD_TURNS) });
      else Object.assign(r, { stop: false, wait: null });
    }
  }
  return { id: raw.id, at: raw.at, src: raw.src, pace: raw.shown ? null : raw.pace, pairs: rows, used: rows.reduce((a, p) => a + p.used, 0), good: rows.every((p) => p.good !== null) ? rows.reduce((a, p) => a + p.good!, 0) : null };
}

/** A pair to look at: how it was solved, and a better way, as the cube was held. */
export interface Example {
  /** The position, in the grip. */
  setup: State;
  own: string[];
  better: string[];
  /** The slot as held; null: the grip is not known, the cross frame's (green in front) is shown. */
  slot: PairSlot | null;
  /** The grip, for a mask. */
  frame: Frame;
}
export function exampleOf(raw: RawF2l, slot: PairSlot): Example | null {
  const { turns, pairs } = read(raw);
  const p = pairs.find((x) => x.slots[0] === slot);
  if (!p?.good) return null;
  const grip = raw.grip(turns[p.last].last);
  const held = grip && heldSlot(slot, raw.frame, grip) ? grip : raw.frame;
  const before = applyMoves(raw.start, raw.moves.slice(0, p.first > 0 ? turns[p.first - 1].last + 1 : 0).map((m) => m.move).join(" "));
  return {
    setup: view(before, held),
    own: heldTokens(p.tokens, raw.frame, held),
    better: heldTokens(p.good.tokens, raw.frame, held),
    slot: held === raw.frame && !(grip && heldSlot(slot, raw.frame, grip)) ? null : heldSlot(slot, raw.frame, held),
    frame: held,
  };
}
