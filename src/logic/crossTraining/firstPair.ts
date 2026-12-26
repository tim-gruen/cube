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
 * AN XCROSS, the pair done with the cross's last turn, has no wait: null, not
 * 0. It is a pass (passMark) and left out of everything that averages waits.
 */

import { type Frame, FRAMES, type State, applyMoves, checks, decodeState, reframe, statesEqual, toCubies, view } from "@wodzik/cubecore/core";
import type { FirstPair, TrainerAttempt } from "../../types/trainer";
import { collapseIdenticalMoves, oneFaceAtATime } from "../moveReduction";
import { BOTTOM_COLOURS } from "../trainerCatalog";
import { type LinePart, TURN_MS, lineParts } from "./execution";

/** A top turn followed by the next turn within this is part of it (the research's "no stop": 0.4 s). */
export const RUN_ON_MS = 400;

type Turn = { move: string; timestamp: number };

export function readFirstPair(moves: readonly Turn[], caseState: State, frame: Frame): FirstPair | null {
  const states = [caseState];
  for (const m of moves) states.push(applyMoves(states.at(-1)!, m.move));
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
  if (crossTurns === moves.length) return found;

  const top = frame.face.U;
  const waiting = [states[crossTurns]];
  for (let k = 0; k < 3; k++) waiting.push(applyMoves(waiting[k], top));
  let start = moves.length - 1;
  while (start > crossTurns && !waiting.some((s) => statesEqual(s, states[start]))) start--;
  const lead = moves[start - 1]?.move;
  for (let quarters = 0; quarters < 2 && start > crossTurns; quarters++) {
    if (lead[0] !== top || moves[start - 1].move !== lead || at(start) - at(start - 1) > RUN_ON_MS) break;
    start--;
  }
  return { ...found, startTurn: start, waitMs: Math.max(0, at(start) - at(crossTurns - 1)) };
}

/** The pair went in with the cross. */
export const isXCross = (a: Pick<TrainerAttempt, "firstPair">): boolean => !!a.firstPair && a.firstPair.waitMs === null;

/** The cross alone, as an attempt of its own: what the solver, the coach and the review can judge. */
export function crossPart(a: TrainerAttempt): TrainerAttempt {
  // Given up: a cross that was done by then is one of its own, else it is one given up.
  const p = a.firstPair ?? (a.type === "cross-pair" && a.isDNF ? doneCross(a) : null);
  if (!p) return a.type === "cross-pair" ? { ...a, type: "cross" } : a;
  return {
    ...a,
    type: "cross",
    moves: a.moves.slice(0, p.crossTurns),
    ...(a.rotations ? { rotations: a.rotations.filter((r) => r.after < p.crossTurns) } : {}),
    moveCount: p.crossMoves,
    timeMs: p.crossMs,
    execMs: p.crossMs,
    isDNF: false,
    firstPair: undefined,
  };
}

function doneCross(a: TrainerAttempt): FirstPair | null {
  const start = a.caseState ? decodeState(a.caseState) : null;
  const frame = frameOf(a);
  return start && frame ? readFirstPair(a.moves, start, frame) : null;
}

/** The attempt as time: the cross, the wait (the turns made to look around are part of it), the pair. */
export function pairLine(a: Pick<TrainerAttempt, "moves">, p: FirstPair, labelFromMs: number): (LinePart & { pair: boolean })[] {
  const cross = lineParts(a.moves.slice(0, p.crossTurns), labelFromMs).map((x) => ({ ...x, pair: false }));
  if (p.startTurn === null || p.waitMs === null) return cross;
  const end = cross.at(-1)!.to;
  const later = a.moves[p.startTurn].timestamp - a.moves[0].timestamp;
  const pair = lineParts(a.moves.slice(p.startTurn), Infinity).map((x) => ({ ...x, from: Math.max(end, x.from + later), to: x.to + later, pair: true }));
  return [...cross, { from: end, to: pair[0].from, turning: false, pair: false, label: `${(p.waitMs / 1000).toFixed(1)} s` }, ...pair];
}

// ─── in words ───

const colourOf = (frame: Frame, side: string) => BOTTOM_COLOURS.find(([f]) => f === frame.face[side as "F"])![1].toLowerCase();
/** By its colours, which stay true however the cube is turned: "green-red". */
const slotName = (frame: Frame, slot: string) => `${colourOf(frame, slot[0])}-${colourOf(frame, slot[1])}`;
const frameOf = (a: Pick<TrainerAttempt, "frameId">) => FRAMES.find((f) => f.id === a.frameId) ?? null;

/** "the green-red pair", "the green-red and blue-red pairs" */
export function pairText(a: Pick<TrainerAttempt, "firstPair" | "frameId">): string {
  const frame = frameOf(a);
  const slots = a.firstPair?.slots ?? [];
  if (!frame || !slots.length) return "the pair";
  return `the ${slots.map((s) => slotName(frame, s)).join(" and ")} ${slots.length > 1 ? "pairs" : "pair"}`;
}

// Places in cubecore's order (Kociemba's).
const CORNERS = ["UFR", "UFL", "UBL", "UBR", "FR", "FL", "BL", "BR"];
const EDGES = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];

/** Where the pair's two pieces were when the cross was done, read from the cube: one sentence; null: can't be told. */
export function whereWasThePair(a: Pick<TrainerAttempt, "firstPair" | "frameId" | "caseState" | "moves">): string | null {
  const frame = frameOf(a);
  const p = a.firstPair;
  const start = a.caseState ? decodeState(a.caseState) : null;
  if (!frame || !start || !p || p.slots.length !== 1 || p.waitMs === null) return null;
  const pieces = toCubies(reframe(applyMoves(start, a.moves.slice(0, p.crossTurns).map((m) => m.move).join(" ")), frame));
  if (!pieces) return null;
  const slot = p.slots[0];
  const corner = CORNERS[pieces.cp.indexOf(CORNERS.indexOf(slot))];
  const edge = EDGES[pieces.ep.indexOf(EDGES.indexOf(slot))];
  const place = (at: string) => {
    if (at === slot) return "in its own slot";
    if (at[0] !== "U") return `in the ${slotName(frame, at)} slot`;
    return at.length === 3 ? `on top between ${colourOf(frame, at[1])} and ${colourOf(frame, at[2])}` : `on top on the ${colourOf(frame, at[1])} side`;
  };
  return `When the cross was done, its corner was ${place(corner)} and its edge ${place(edge)}.`;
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

/**
 * The next limit: when 8 of the last 10 waits were within this one, what 6 of
 * them were within, and at least 0.1 s less. It never gets looser (a longer
 * cross is harder; for that the length goes back). Null: stays.
 */
export function tighterWait(attempts: readonly TrainerAttempt[], now: AutoWait): number | null {
  if (now.ms <= GOAL_WAIT_MS) return null;
  const waits = attempts
    .filter((a) => a.trainMode === "plan" && !a.retry && !a.hintUsed && a.endedAt > now.since)
    // Given up once the cross was done: the pair was not found at all.
    .flatMap((a) => (a.isDNF ? (crossPart(a).isDNF ? [] : Infinity) : (a.firstPair?.waitMs ?? [])))
    .slice(-WINDOW);
  if (waits.length < WINDOW || waits.filter((w) => w <= now.ms).length < WITHIN) return null;
  return Math.max(GOAL_WAIT_MS, Math.min(now.ms - 100, tenth(quantile(waits, 0.5))));
}
