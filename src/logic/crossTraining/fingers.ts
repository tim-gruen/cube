/**
 * What makes a cross easy for the hands, and practising one until it flows
 * (docs/coach/17-cross-theory.md, 4).
 *
 * THE FRONT. Nothing helps the fingers more than the side in front, and it
 * costs nothing before the first turn. So after a try that was right it is said
 * when the very same turns need fewer B turns with another front. By our own
 * model of the fingers (crossCoach/effort), a rule of thumb.
 *
 * UNTIL IT FLOWS. For a stop that came three times at the same turn of the same
 * turns: once slowly and without a stop, then at normal speed until two in a
 * row have none. A second stop at one place: only the turns around it. The
 * numbers are the doc's.
 *
 * Pure.
 */

import { type Frame, FRAMES, parseAlg } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { rotatedFrame } from "../crossCoach/coach";
import { B, faceOf, moveIndex, parseTokens, tokensOf } from "../crossCoach/crossModel";
import { Y_TURNS, afterRotation, effortOf } from "../crossCoach/effort";
import { colourName } from "../crossCoach/steps";
import { heldMoves } from "../frameView";
import { type Stop, aroundStop, holdOf, placeText, stopOf, written } from "./stops";

/** So much easier (about one R) that turning the cube first is worth saying. */
const WORTH = 1;

export interface EasierFront {
  front: string;
  frame: Frame;
  tokens: string[];
  /** By crossCoach/effort: to weigh it against another way. */
  effort: number;
  text: string;
  /** Above those turns, where the front is shown beside them. */
  caption: string;
}
/** The same turns with another front, where that saves B turns; null: it was held well, or it cannot be read. */
export function easierFront(a: TrainerAttempt): EasierFront | null {
  const frame = FRAMES.find((f) => f.id === a.frameId) && holdOf(a);
  if (!frame || a.isDNF || !a.moves.length) return null;
  const own = heldMoves(parseAlg(written(a)), frame).map(moveIndex);
  const bs = (moves: readonly number[]) => moves.filter((m) => faceOf(m) === B).length;
  const now = effortOf(own).effort;
  const best = Y_TURNS.map((r) => ({ r, moves: afterRotation(own, r) }))
    .map((w) => ({ ...w, effort: effortOf(w.moves).effort }))
    .reduce((x, y) => (y.effort < x.effort ? y : x));
  if (now - best.effort < WORTH || bs(best.moves) >= bs(own)) return null;
  const turned = rotatedFrame(frame, best.r);
  const front = colourName(turned.face.F);
  const less = bs(best.moves) ? "fewer B turns" : "no B";
  return { front, frame: turned, tokens: tokensOf(best.moves), effort: best.effort, text: `With ${front} in front your turns have ${less}.`, caption: `Your own turns, but ${less}:` };
}

/** One's own turns held better come before another way, unless that is easier by as much again. */
export const holdFirst = (front: EasierFront, other: { effort: number } | null | undefined): boolean => !other || front.effort - other.effort < WORTH;

// ─── until it flows ───

export const SPEED_TRIES = 6;
const SLOW_TRIES = 2;
const IN_A_ROW = 2;
/** Tries with other turns before it is left. */
const OTHERS = 2;
/** A slow try stops where one gap is this much longer than its usual one. */
const UNEVEN = 2.5;

export interface Flow {
  /** The turns, as the cube names them, and as they were held. */
  turns: string;
  shown: string;
  part: "slow" | "speed";
  /** Tries of this part, how many of the last ones had no stop, and with other turns. */
  tries: number;
  row: number;
  others: number;
  /** The turns it stopped at. */
  stops: number[];
}
export interface FlowSays {
  head: string;
  /** Null: neither right nor wrong. */
  good: boolean | null;
  why: string;
  todo: string;
  /** Null: it is over. */
  next: Flow | null;
  /** Over, because these turns do not go: to be practised alone. */
  practise?: string[];
}

export const flowTask = (f: Flow): string => (f.part === "slow" ? `Once slowly, without a stop: ${f.shown}. The time does not count.` : `At your normal speed: ${f.shown}`);

/** `a`: the try whose stop came back. */
export function startFlow(a: TrainerAttempt): Flow {
  return { turns: written(a), shown: tokensOf(parseTokens(stopOf(a)?.turns ?? written(a).split(" "))).join(" "), part: "slow", tries: 0, row: 0, others: 0, stops: [] };
}

const middle = (xs: number[]) => [...xs].sort((x, y) => x - y)[xs.length >> 1] ?? 0;
/** Turning slowly every gap is long: a stop is one that stands out. */
function unevenStop(a: TrainerAttempt, stop: Stop, maxMs: number): boolean {
  const gaps = a.moves.slice(1).map((m, i) => m.timestamp - a.moves[i].timestamp);
  return stop.ms > Math.max(maxMs, UNEVEN * middle(gaps));
}

export function flowAfter(f: Flow, a: TrainerAttempt, maxMs: number): FlowSays {
  const over = (head: string, good: boolean | null, why: string, todo: string, practise?: string[]): FlowSays => ({ head, good, why, todo, next: null, ...(practise && { practise }) });
  const go = (head: string, good: boolean | null, why: string, next: Flow, todo = flowTask(next)): FlowSays => ({ head, good, why, todo, next });
  if (a.isDNF) return over("Given up", null, "It was practice, so it counts for nothing.", "The next scramble is a new one.");
  if (written(a) !== f.turns) {
    const others = f.others + 1;
    return others >= OTHERS ? over("Other turns", null, "Twice you turned something else.", "Leave it at that. The next scramble is a new one.") : go("Other turns", null, "It is about the same ones.", { ...f, others });
  }
  const stop = stopOf(a);
  const tries = f.tries + 1;
  if (f.part === "slow") {
    const stopped = !!stop && unevenStop(a, stop, maxMs);
    if (stopped && tries < SLOW_TRIES) return go("A stop", false, `At ${placeText(stop)}.`, { ...f, tries });
    return go(stopped ? "A stop" : "Even", !stopped, stopped ? `At ${placeText(stop)}.` : "No stop in it.", { ...f, part: "speed", tries: 0, row: 0 });
  }
  if (stop && stop.ms > maxMs) {
    if (f.stops.includes(stop.beforeMove)) return over("The same place", false, `Another stop at ${placeText(stop)}.`, "Practise those turns alone, then the whole cross again.", aroundStop(stop));
    if (tries >= SPEED_TRIES) return over("Enough for now", null, `${SPEED_TRIES} tries, and it does not flow yet.`, "The next scramble is a new one.");
    return go("A stop", false, `At ${placeText(stop)}.`, { ...f, tries, row: 0, stops: [...f.stops, stop.beforeMove] });
  }
  const row = f.row + 1;
  if (row >= IN_A_ROW) return over("It flows", true, "Two in a row without a stop.", "The next scramble is a new one.");
  if (tries >= SPEED_TRIES) return over("Enough for now", null, `${SPEED_TRIES} tries, and the last one had no stop.`, "The next scramble is a new one.");
  return go("No stop", true, "Once more like that.", { ...f, tries, row });
}
