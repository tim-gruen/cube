/**
 * One position of a pair, done until it is right three times, with both hands
 * on the cube: the cube is brought there turn by turn, then the pair is solved.
 *
 *   lesson   the way is shown the first time and followed turn by turn. Then
 *            the same position without it, until three tries were right.
 *   test     the position comes without a word, among others. Solved well, that
 *            was it. If not, it becomes a lesson.
 *
 * Getting there is short: from a finished F2L the pair is taken out by another
 * usual way of the case (backwards), so nobody has to turn in the answer
 * itself. The last layer does not matter, and the other pairs stay in.
 *
 * Right is a way of hardly more turns than the one shown, or one that is
 * listed as fine for the case. Never how long it took.
 *
 * Four turns of the bottom face ask for help, as everywhere in the trainers:
 * without the way they bring it, everywhere else they go on.
 *
 * Pure.
 */

import { type Frame, type Move, type State, applyMoves, checks, formatAlg, invert, parseAlg, simplify, solvedState, statesEqual, toFaceTurns, view } from "@wodzik/cubecore/core";
import { F2L_WAYS } from "../f2lPatterns/cases";
import { clearlyBetter, goodSolution, positionOf, solves, withAuf, writtenTurns } from "../f2lPatterns/good";
import { followSequence } from "../cubecoreSequence";
import { type FollowView, type Leg, followView } from "../followCube";
import { heldAlg } from "../frameView";
import { pairText } from "../insights/f2lAlgs";
import { heldLetter, physicalAlg } from "../insights/held";
import { collapseIdenticalMoves } from "../moveReduction";
import type { PairSlot } from "../lookahead/turns";
import { createRetryGesture, GESTURE_TURNS } from "../crossTraining/retryGesture";
import type { GoodWay } from "./read";

/** So often right, and on. */
export const RIGHT = 3;
/** Turns over the way shown that still are "right": a turn of the top put elsewhere. */
const SLACK = 1;
/** This many turns over twice the way: lost. */
const LOST = 8;
/** The setup may take this many turns more than the way backwards, to be another one. */
const SETUP_MORE = 2;
/** Lost: what was turned is taken back if it was no more than this, else the solver finds a way. */
const UNDO_MAX = 14;
/** Off the setup by so many turns: a new way there. */
const REPLAN_AFTER = 4;

export interface PairTask {
  frame: Frame;
  /** As held in `frame`. */
  slot: PairSlot;
  way: GoodWay;
  /** Ways that solve it from the same place, as face turns in `frame`; the setup is one of them backwards. */
  setups: string[];
}
const AUFS = ["", "U", "U2", "U'"];
const others = (v: State, slot: PairSlot) => checks.SLOTS.filter((s) => s !== slot && checks.pairSolved(v, s));
const keepsAll = (v: State, slot: PairSlot, before: readonly PairSlot[]) => checks.crossSolved(v) && checks.pairSolved(v, slot) && before.every((s) => checks.pairSolved(v, s));

export function pairTask(frame: Frame, slot: PairSlot, way: GoodWay): PairTask {
  const own = formatAlg(simplify(parseAlg(way.tokens.join(" "))));
  const home = view(solvedState(), frame);
  const at = applyMoves(home, invert(parseAlg(own)));
  const listed = way.caseId && others(at, slot).length === 3 ? F2L_WAYS[slot][way.caseId] : [];
  const setups = listed.flatMap((alg) => {
    if (pairText(facesOf(alg)) === pairText(way.tokens)) return [];
    for (const auf of AUFS) {
      const tokens = facesOf(withAuf(auf, alg));
      if (tokens.length <= way.tokens.length + SETUP_MORE && checks.f2lSolved(applyMoves(at, tokens.join(" ")))) return [tokens.join(" ")];
    }
    return [];
  });
  // the short ones: getting there is no part of it
  const least = Math.min(...setups.map(turnsIn));
  return { frame, slot, way, setups: setups.length ? setups.filter((s) => turnsIn(s) <= least + 1) : [own] };
}
const turnsIn = (alg: string) => alg.split(" ").length;
const facesOf = (alg: string) => formatAlg(simplify(toFaceTurns(alg).moves)).split(" ").filter(Boolean);

/** A case by itself in a slot, the top turned as chance has it. */
export function caseTask(frame: Frame, caseId: string, slot: PairSlot, findWay: (setup: State, slot: PairSlot, own: string[], frame: Frame) => GoodWay | null, random: () => number = Math.random): PairTask | null {
  const at = positionOf(caseId, slot, view(solvedState(), frame));
  if (!at) return null;
  const auf = AUFS[Math.floor(random() * AUFS.length)];
  const setup = auf ? applyMoves(at, auf) : at;
  const way = findWay(setup, slot, [], frame);
  return way && goodSolution(setup, slot)?.caseId === caseId ? pairTask(frame, slot, way) : null;
}

export type Phase =
  /** The way to the position is being worked out (cube not where a short one starts). */
  | "planning"
  | "setup"
  /** Following the way. */
  | "shown"
  | "alone"
  | "done";
export interface Turned {
  move: string;
  t: number;
}
export interface Outcome {
  /** right: as short as asked · long: solved in too many turns · lost: help was asked for, or it got long. */
  how: "right" | "long" | "lost";
  turns: number;
  shown: boolean;
  /** The position and what was turned, for the record. */
  from: State;
  moves: Turned[];
}
export interface Run {
  task: PairTask;
  phase: Phase;
  /** setup, shown: what is being followed. */
  leg: Leg | null;
  /** The position, physical. */
  from: State | null;
  turned: Turned[];
  right: number;
  need: number;
  /** The next try is done with the way in sight. */
  show: boolean;
  /** A test that went well at once needs no more. */
  test: boolean;
  /** Of the try just over. */
  last: Outcome | null;
  /** Tries so far. */
  tries: number;
  skipped: boolean;
}

export function startRun(task: PairTask, cube: State, test: boolean, random: () => number = Math.random): Run {
  return plan({ task, phase: "planning", leg: null, from: null, turned: [], right: 0, need: test ? 1 : RIGHT, show: !test, test, last: null, tries: 0, skipped: false }, cube, random);
}

/**
 * The short way to the position: nothing where the cube is at it already,
 * what was `turned` taken back, or from a finished F2L a way of the case
 * backwards. Else "planning", and the solver has to find one to `target`.
 */
function plan(r: Run, cube: State, random: () => number = Math.random, turned: readonly Turned[] = []): Run {
  const { frame, setups, slot, way } = r.task;
  const base: Run = { ...r, leg: null, turned: [], from: null, phase: "planning" };
  if (solves(view(cube, frame), slot, way.tokens)) return begin({ ...base, from: cube });
  const undo = r.from && turned.length ? invert(simplify(parseAlg(turned.map((m) => m.move).join(" ")))) : [];
  if (undo.length && undo.length <= UNDO_MAX && statesEqual(applyMoves(cube, undo), r.from!)) return planned(base, cube, undo);
  if (!checks.f2lSolved(view(cube, frame))) return base;
  const back = invert(parseAlg(physicalAlg(frame, setups[Math.floor(random() * setups.length)])));
  return planned(base, cube, back);
}
/** Where the solver is to bring the cube: the position, with a solved last layer behind it. */
export const target = (r: Run): State => applyMoves(solvedState(), invert(parseAlg(physicalAlg(r.task.frame, r.task.way.tokens.join(" ")))));
export function planned(r: Run, cube: State, moves: readonly Move[]): Run {
  const from = applyMoves(cube, [...moves]);
  if (!moves.length) return begin({ ...r, from: cube });
  return { ...r, phase: "setup", from, leg: { tokens: moves.map((m) => heldAlg([m], r.task.frame)), start: cube, turns: [] } };
}
const begin = (r: Run): Run => ({ ...r, phase: r.show ? "shown" : "alone", turned: [], leg: r.show ? { tokens: r.task.way.written.split(" "), start: r.from!, turns: [] } : null });

const countTurns = (moves: readonly Turned[]) => collapseIdenticalMoves(moves.map((m) => m.move));
/** As short as the way shown (one turn over is fine), or a listed way of the case, or at least not clearly worse. */
export function isWell(task: PairTask, moves: readonly Turned[]): boolean {
  const own = countTurns(moves).map((m) => heldLetter(task.frame, m).replace("2'", "2"));
  const n = task.way.tokens.length;
  if (own.length <= n + SLACK) return true;
  return own.length < n + 3 && !clearlyBetter({ caseId: task.way.caseId, tokens: task.way.tokens, turns: n, written: task.way.written }, own);
}

/** The turns of a try as they were made: the way shown has as many as it is written with, whatever the cube reports for a slice. */
export const turnsMade = (task: PairTask, o: Outcome): number => {
  const own = countTurns(o.moves).map((m) => heldLetter(task.frame, m));
  return pairText(own) === pairText(task.way.tokens) && own.length === task.way.tokens.length ? writtenTurns(task.way.written) : o.turns;
};

/** A quarter turn of the cube; `cube`: where it is after it. */
export function turn(r: Run, cube: State, move: string, t: number, random: () => number = Math.random): Run {
  if (r.phase === "planning" || r.phase === "done") return r;
  const { frame, slot } = r.task;
  const v = view(cube, frame);
  if (r.phase === "setup") {
    if (statesEqual(cube, r.from!)) return begin(r);
    const leg: Leg = { ...r.leg!, turns: [...r.leg!.turns, move] };
    const undo = followSequence(leg.tokens.join(" "), { start: leg.start, frame }, leg.turns)?.progress.undo.length ?? 0;
    // the top turned once more after the pair, or on to somewhere else altogether: from here, then
    if (undo > 0 && checks.f2lSolved(v)) return plan(r, cube, random);
    return undo >= REPLAN_AFTER ? { ...r, phase: "planning", leg: null, from: null } : { ...r, leg };
  }
  const turned = [...r.turned, { move, t }];
  const before = others(view(r.from!, frame), slot);
  if (keepsAll(v, slot, before)) {
    const shown = r.phase === "shown";
    const well = shown || isWell(r.task, turned);
    return over({ ...r, turned }, well ? "right" : "long", cube, random);
  }
  if (r.phase === "shown") return { ...r, turned, leg: { ...r.leg!, turns: [...r.leg!.turns, move] } };
  if (countTurns(turned).length > 2 * r.task.way.tokens.length + LOST) return over({ ...r, turned }, "lost", cube, random);
  return { ...r, turned };
}

function over(r: Run, how: Outcome["how"], cube: State, random: () => number): Run {
  const last: Outcome = { how, turns: countTurns(r.turned).length, shown: r.phase === "shown", from: r.from!, moves: r.turned };
  const right = r.right + (how === "right" ? 1 : 0);
  const next: Run = { ...r, last, right, tries: r.tries + 1, show: how !== "right" };
  // a test that went wrong: from here on it is learned
  if (how !== "right" && r.need < RIGHT) next.need = RIGHT;
  if (right >= next.need) return { ...next, phase: "done", leg: null };
  return plan(next, cube, random, how === "lost" ? r.turned : []);
}

/** Four turns of the bottom face: without the way that asks for it, with it that is enough of this pair. */
export function askHelp(r: Run, cube: State): Run {
  if (r.phase !== "alone") return { ...r, phase: "done", leg: null, skipped: true };
  // (the four turns are in the log and changed nothing)
  return over({ ...r, turned: r.turned.slice(0, -GESTURE_TURNS) }, "lost", cube, Math.random);
}
/** The gesture for this pair's bottom face. */
export function helpGesture(frame: Frame) {
  const g = createRetryGesture();
  g.arm(frame.face.D);
  return g;
}

export const viewOfLeg = (r: Run): FollowView | null => (r.leg ? followView(r.leg, r.task.frame) : null);

