/**
 * "Cross + first pair": one attempt from the first turn until the cross and any
 * one pair are done. What it trains is the step between the two: knowing the
 * pair before the cross is finished (docs/coach/01-research.md, 2.2 B).
 *
 * THE WAIT is the time from the cross's last turn to the first turn of the
 * pair. What counts as that first turn:
 *
 * 1. The cross ends with the first turn after which it is solved.
 * 2. Turning the top layer to look around is not starting a pair, and neither
 *    is a turn that is taken back. So the pair starts when the cube leaves the
 *    position it had at the end of the cross, top layer turned any way, for
 *    good: with the first turn after the last time it was in that position.
 * 3. That turn is never one of the top layer. But most pairs do begin by
 *    putting the top layer right, so one top move (a quarter or a half turn)
 *    right before it belongs to the pair, if it ran on into it: no more than
 *    RUN_ON_MS between its turns and the next one.
 *
 * Turn times mark finished turns, so a wait contains the turn itself (0.1 to
 * 0.2 s) and is never quite 0.
 *
 * CROSS + TWO PAIRS is the same once more: the second pair's wait runs from the
 * end of the first pair, and its first turn is found by the same rules.
 *
 * AN XCROSS, the pair done with the cross's last turn, has no wait: null, not
 * 0. It is a pass (passMark) and left out of everything that averages waits.
 */

import { judgedTime } from "../algDrill/judged";
import { type Frame, FRAMES, type State, applyMoves, checks, decodeState, reframe, statesEqual, toCubies, view } from "@wodzik/cubecore/core";
import type { FirstPair, SecondPair, TrainerAttempt } from "../../types/trainer";
import { collapseIdenticalMoves, oneFaceAtATime } from "../moveReduction";
import { BOTTOM_COLOURS, pairsOf } from "../trainerCatalog";
import { type LinePart, TURN_MS, lineParts } from "./execution";

/** A top turn followed by the next turn within this is part of it (the research's "no stop": 0.4 s). */
export const RUN_ON_MS = 400;

type Turn = { move: string; timestamp: number };

/** The case, and the cube after each turn. */
function through(moves: readonly Turn[], caseState: State): State[] {
  const states = [caseState];
  for (const m of moves) states.push(applyMoves(states.at(-1)!, m.move));
  return states;
}

/** The turn that begins what comes after the first `done` turns, by the rules above. */
function beginning(moves: readonly Turn[], states: readonly State[], done: number, frame: Frame): { startTurn: number; waitMs: number } {
  const at = (i: number) => moves[i].timestamp;
  const top = frame.face.U;
  const waiting = [states[done]];
  for (let k = 0; k < 3; k++) waiting.push(applyMoves(waiting[k], top));
  let start = moves.length - 1;
  while (start > done && !waiting.some((s) => statesEqual(s, states[start]))) start--;
  const lead = moves[start - 1]?.move;
  for (let quarters = 0; quarters < 2 && start > done; quarters++) {
    if (lead[0] !== top || moves[start - 1].move !== lead || at(start) - at(start - 1) > RUN_ON_MS) break;
    start--;
  }
  return { startTurn: start, waitMs: Math.max(0, at(start) - at(done - 1)) };
}

/** `moves`: up to the end of the first pair. */
export function readFirstPair(moves: readonly Turn[], caseState: State, frame: Frame): FirstPair | null {
  const states = through(moves, caseState);
  const crossTurns = states.findIndex((s, i) => i > 0 && checks.crossSolved(view(s, frame)));
  if (crossTurns < 0) return null;
  const at = (i: number) => moves[i].timestamp;
  const found: FirstPair = {
    crossTurns,
    crossMoves: collapseIdenticalMoves(oneFaceAtATime(moves.slice(0, crossTurns).map((m) => m.move))).length,
    crossMs: at(crossTurns - 1) - at(0),
    slots: checks.solvedPairs(view(states.at(-1)!, frame)),
    startTurn: null,
    waitMs: null,
  };
  return crossTurns === moves.length ? found : { ...found, ...beginning(moves, states, crossTurns, frame) };
}

/** What came after the first pair; null while there is none. */
function readSecondPair(moves: readonly Turn[], caseState: State, frame: Frame): SecondPair | null {
  const states = through(moves, caseState);
  const pairs = (s: State) => (checks.crossSolved(view(s, frame)) ? checks.solvedPairs(view(s, frame)) : []);
  const firstTurns = states.findIndex((s, i) => i > 0 && pairs(s).length > 0);
  if (firstTurns < 0) return null;
  const first = pairs(states[firstTurns]);
  const found: SecondPair = { firstTurns, slots: pairs(states.at(-1)!).filter((s) => !first.includes(s as never)), startTurn: null, waitMs: null };
  return firstTurns === moves.length ? found : { ...found, ...beginning(moves, states, firstTurns, frame) };
}

/** A finished attempt at the cross and `asked` pairs. */
export function readPairs(moves: readonly Turn[], caseState: State, frame: Frame, asked: 1 | 2): Pick<TrainerAttempt, "firstPair" | "secondPair"> {
  const secondPair = asked === 2 ? readSecondPair(moves, caseState, frame) : null;
  const firstPair = readFirstPair(secondPair ? moves.slice(0, secondPair.firstTurns) : moves, caseState, frame);
  return firstPair ? { firstPair, ...(secondPair ? { secondPair } : {}) } : {};
}

/** The pair went in with the cross. */
export const isXCross = (a: Pick<TrainerAttempt, "firstPair">): boolean => !!a.firstPair && a.firstPair.waitMs === null;

/** The cross alone, as an attempt of its own: what the solver, the coach and the review can judge. */
export function crossPart(a: TrainerAttempt): TrainerAttempt {
  if (a.idea) return { ...a, type: "cross" };
  const f = a.follow;
  // Only its cross, and the piece that was followed stays in colour.
  if (f)
    return {
      ...a,
      type: "cross",
      slot: a.type === "cross-corner" ? `${f.slot} corner` : f.slot,
      moves: a.moves.slice(0, f.crossTurns ?? a.moves.length),
      ...(a.rotations && f.crossTurns !== undefined ? { rotations: a.rotations.filter((r) => r.after - (r.of ?? 0) < f.crossTurns!) } : {}),
      // Given up only at the question: the cross was done.
      isDNF: a.isDNF && f.crossTurns === undefined,
      follow: undefined,
    };
  // Given up: a cross that was done by then is one of its own, else it is one given up.
  const withPairs = pairsOf(a.type) > 0;
  const p = a.firstPair ?? (withPairs && a.isDNF ? doneCross(a) : null);
  if (!p) return withPairs ? { ...a, type: "cross" } : a;
  return {
    ...a,
    type: "cross",
    moves: a.moves.slice(0, p.crossTurns),
    ...(a.rotations ? { rotations: a.rotations.filter((r) => r.after - (r.of ?? 0) < p.crossTurns) } : {}),
    moveCount: p.crossMoves,
    timeMs: p.crossMs,
    execMs: p.crossMs,
    isDNF: false,
    firstPair: undefined,
    secondPair: undefined,
  };
}

function doneCross(a: TrainerAttempt): FirstPair | null {
  const start = a.caseState ? decodeState(a.caseState) : null;
  const frame = frameOf(a);
  return start && frame ? readFirstPair(a.moves, start, frame) : null;
}

/** The attempt as time: the cross, then each pair after its wait (the turns made to look around are part of it). */
export function pairLine(a: Pick<TrainerAttempt, "moves" | "secondPair">, p: FirstPair, labelFromMs: number): (LinePart & { pair: boolean })[] {
  const line = lineParts(a.moves.slice(0, p.crossTurns), labelFromMs).map((x) => ({ ...x, pair: false }));
  const add = (start: number | null, stop: number, waitMs: number | null, max?: number) => {
    if (start === null || waitMs === null) return;
    const end = line.at(-1)!.to;
    const later = a.moves[start].timestamp - a.moves[0].timestamp;
    const pair = lineParts(a.moves.slice(start, stop), Infinity).map((x) => ({ ...x, from: Math.max(end, x.from + later), to: x.to + later, pair: true }));
    line.push({ from: end, to: pair[0].from, turning: false, pair: false, label: max === undefined ? `${(waitMs / 1000).toFixed(1)} s` : judgedTime(waitMs, max) }, ...pair);
  };
  const second = a.secondPair;
  add(p.startTurn, second?.firstTurns ?? a.moves.length, p.waitMs, p.maxWaitMs);
  if (second) add(second.startTurn, a.moves.length, second.waitMs, second.maxWaitMs);
  return line;
}

// ─── in words ───

const colourOf = (frame: Frame, side: string) => BOTTOM_COLOURS.find(([f]) => f === frame.face[side as "F"])![1].toLowerCase();
/** By its colours, which stay true however the cube is turned: "green-red". */
const slotName = (frame: Frame, slot: string) => `${colourOf(frame, slot[0])}-${colourOf(frame, slot[1])}`;
const frameOf = (a: Pick<TrainerAttempt, "frameId">) => FRAMES.find((f) => f.id === a.frameId) ?? null;

export type Which = "first" | "second";

/** "the green-red pair", "the green-red and blue-red pairs" */
export function pairText(a: Pick<TrainerAttempt, "firstPair" | "secondPair" | "frameId">, which: Which = "first"): string {
  const frame = frameOf(a);
  const slots = (which === "first" ? a.firstPair : a.secondPair)?.slots ?? [];
  if (!frame || !slots.length) return which === "first" ? "the pair" : "the second pair";
  return `the ${slots.map((s) => slotName(frame, s)).join(" and ")} ${slots.length > 1 ? "pairs" : "pair"}`;
}

// Places in cubecore's order (Kociemba's).
const CORNERS = ["UFR", "UFL", "UBL", "UBR", "FR", "FL", "BL", "BR"];
const EDGES = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];

type Placed = Pick<TrainerAttempt, "firstPair" | "secondPair" | "frameId" | "caseState" | "moves">;
/** Where the pair's two pieces were when what came before was done, read from the cube; null: can't be told. */
function places(a: Placed, which: Which): { frame: Frame; slot: string; corner: string; edge: string; place: (at: string) => string } | null {
  const frame = frameOf(a);
  const p = which === "first" ? a.firstPair : a.secondPair;
  const turns = which === "first" ? a.firstPair?.crossTurns : a.secondPair?.firstTurns;
  const start = a.caseState ? decodeState(a.caseState) : null;
  if (!frame || !start || !p || p.slots.length !== 1 || p.waitMs === null) return null;
  const pieces = toCubies(reframe(applyMoves(start, a.moves.slice(0, turns).map((m) => m.move).join(" ")), frame));
  if (!pieces) return null;
  const slot = p.slots[0];
  const corner = CORNERS[pieces.cp.indexOf(CORNERS.indexOf(slot))];
  const edge = EDGES[pieces.ep.indexOf(EDGES.indexOf(slot))];
  const place = (at: string) => {
    if (at === slot) return "in its own slot";
    if (at[0] !== "U") return `in the ${slotName(frame, at)} slot`;
    return at.length === 3 ? `on top between ${colourOf(frame, at[1])} and ${colourOf(frame, at[2])}` : `on top on the ${colourOf(frame, at[1])} side`;
  };
  return { frame, slot, corner, edge, place };
}

/** That in one sentence. */
export function whereWasThePair(a: Placed, which: Which = "first"): string | null {
  const p = places(a, which);
  return p && `When the ${which === "first" ? "cross" : "first pair"} was done, its corner was ${p.place(p.corner)} and its edge ${p.place(p.edge)}.`;
}

/** The piece to watch when the same case comes again: the corner, or the edge when the corner is in its slot already. Said so that it stands alone before the first turn. */
export function watchFor(a: Placed, which: Which = "first"): string | null {
  const p = places(a, which);
  if (!p) return null;
  const edge = p.corner === p.slot;
  const piece = edge ? `${slotName(p.frame, p.slot)} edge` : `${colourOf(p.frame, "D")}-${slotName(p.frame, p.slot)} corner`;
  const before = which === "first" ? "cross" : "first pair";
  return `After your ${before} the ${piece} is ${p.place(edge ? p.edge : p.corner)}. Watch it while the ${before} goes in.`;
}

// ─── how long it may take ───

/** The goal: a rule of thumb, no measurement (research, section 3). */
export const GOAL_WAIT_MS = 500;
/** Where to start with nothing to go by: the usual stop after the cross at 12 to 15 s (research, 1.2). */
const USUAL_WAIT_MS = 1000;
const SLOWEST_WAIT_MS = 2000;
export const WAIT_CHOICES = [500, 700, 1000, 1500] as const;

/** The limit in force and since when (Date.now()) waits count towards the next one. */
export interface AutoWait {
  ms: number;
  since: number;
}

const tenth = (ms: number) => Math.ceil(ms / 100 - 1e-9) * 100;
const quantile = (xs: readonly number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))];
const FEWEST = 5;

/** The first limit: your own usual wait, from your last solves. */
export function firstWait(recent: readonly number[]): number {
  if (recent.length < FEWEST) return USUAL_WAIT_MS;
  return Math.min(SLOWEST_WAIT_MS, Math.max(GOAL_WAIT_MS, tenth(quantile(recent, 0.5))));
}

const WINDOW = 10;
const WITHIN = 8;

/** What was waited before a pair. Given up: endless for the pair that was not found; undefined: there was none to find yet, or it went in with what came before. */
function waited(a: TrainerAttempt, which: Which): number | undefined {
  if (!a.isDNF) return (which === "first" ? a.firstPair : a.secondPair)?.waitMs ?? undefined;
  const start = a.caseState ? decodeState(a.caseState) : null;
  const frame = frameOf(a);
  const { firstPair, secondPair } = start && frame ? readPairs(a.moves, start, frame, 2) : {};
  if (!firstPair) return undefined;
  if (which === "first") return secondPair ? (firstPair.waitMs ?? undefined) : Infinity;
  return secondPair ? Infinity : undefined;
}

/**
 * The next limit: when 8 of the last 10 waits were within this one, what 6 of
 * them were within, and at least 0.1 s less. It never gets looser (a longer
 * cross is harder; for that the length goes back). Null: stays.
 */
export function tighterWait(attempts: readonly TrainerAttempt[], now: AutoWait, which: Which = "first"): number | null {
  if (now.ms <= GOAL_WAIT_MS) return null;
  const waits = attempts
    .filter((a) => a.trainMode === "plan" && !a.retry && !a.hintUsed && a.endedAt > now.since)
    .flatMap((a) => waited(a, which) ?? [])
    .slice(-WINDOW);
  if (waits.length < WINDOW || waits.filter((w) => w <= now.ms).length < WITHIN) return null;
  return Math.max(GOAL_WAIT_MS, Math.min(now.ms - 100, tenth(quantile(waits, 0.5))));
}

// ─── for a coach's block ───

/** What a block asks for: `services/trainerNav` hands these to the page, and the page's own verdict goes by the same. */
export interface PairMark {
  maxPauseMs: number;
  maxWaitMs: number;
  /** Cross + two pairs. */
  maxSecondWaitMs?: number;
}

/** Whether a finished attempt keeps it, whatever the user's own limits were. A pair that went in with what came before was not waited for, and with an xcross the cross is not judged. */
export function keepsMark(a: Pick<TrainerAttempt, "firstPair" | "secondPair" | "longestPauseMs" | "isDNF" | "hintUsed">, m: PairMark): boolean {
  const p = a.firstPair;
  if (!p || a.isDNF || a.hintUsed) return false;
  if (p.waitMs !== null && ((a.longestPauseMs ?? 0) > m.maxPauseMs || p.waitMs > m.maxWaitMs)) return false;
  return m.maxSecondWaitMs === undefined || (!!a.secondPair && (a.secondPair.waitMs ?? 0) <= m.maxSecondWaitMs);
}
