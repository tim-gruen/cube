/**
 * What a stop in the turning says, and what it does not.
 *
 * The cube reports the end of each turn. A turn that got stuck and a look
 * before it are the same number, so one stop has no cause: it is named with
 * its place and its length, and that is all (docs/coach/17-cross-theory.md, 5).
 * Two things say more:
 *
 * - A stop between the two quarters of a half turn: nobody plans there.
 * - The same case with the SAME TURNS, and a stop at the same turn again. The
 *   way is known by then. Twice is a hint, three times in a row are the hands.
 *   A repeat with other turns says nothing: the same hole in the plan can come
 *   back with them.
 *
 * Gone the next time says that it is gone, not why.
 *
 * Pure.
 */

import { type Frame, FRAMES, decodeState, formatMove, parseAlg, reframe } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { crossKey, readCross } from "../crossCoach/crossModel";
import { heldMoves } from "../frameView";
import { heldAt } from "../insights/f2lFlow";
import { writtenMoves } from "../moveReduction";
import { type Pause, longestPause } from "./execution";
import { crossPart } from "./firstPair";

export interface Stop extends Pause {
  /** The written turns, as they were held. */
  turns: string[];
}

/** How it was held: as the cube says, else as the case was shown. */
export function holdOf(a: TrainerAttempt): Frame | null {
  const shown = FRAMES.find((f) => f.id === a.frameId) ?? null;
  const held = heldAt(a, 0);
  return held && shown && held.face.D === shown.face.D ? held : shown;
}

/** The longest stop of an attempt (of its cross, where more came after it). */
export function stopOf(attempt: TrainerAttempt): Stop | null {
  const a = crossPart(attempt);
  const p = longestPause(a.moves);
  if (!p) return null;
  const frame = holdOf(attempt);
  const turns = writtenMoves(a.moves.map((m) => m.move)).map(({ move }) => (frame ? heldMoves(parseAlg(move), frame).map(formatMove).join(" ") : move));
  return { ...p, turns };
}

/** "turn 4, F after D"; without letters where there are none to give. */
export const placeText = (s: Stop): string => {
  const [at, before] = [s.turns[s.beforeMove - 1], s.turns[s.beforeMove - 2]];
  return `turn ${s.beforeMove}${s.inside || !at || !before ? "" : `, ${at} after ${before}`}`;
};

/** The three or four turns around it: what there is to practise. */
export const aroundStop = (s: Stop): string[] => s.turns.slice(Math.max(0, Math.min(s.beforeMove - 3, s.turns.length - 4)), Math.max(0, Math.min(s.beforeMove - 3, s.turns.length - 4)) + 4);

/** The turns of its cross, as the cube names them, two quarters as one. */
export const written = (a: TrainerAttempt) => writtenMoves(crossPart(a).moves.map((m) => m.move)).map((m) => m.move).join(" ");

/** The same case: of a cross only its four edges count, the rest of the cube may lie anywhere. */
function caseKey(a: TrainerAttempt): string | null {
  const state = a.caseState ? decodeState(a.caseState) : null;
  const frame = FRAMES.find((f) => f.id === a.frameId);
  if (!state || !frame) return null;
  const cross = crossPart(a).type === "cross" ? readCross(reframe(state, frame)) : null;
  return `${a.type} ${a.slot ?? ""} ${frame.face.D} ${cross ? `${frame.id} ${crossKey(cross)}` : a.caseState}`;
}

/** Those right before `a` with the same case and the same turns, the last one first. */
function knownBefore(a: TrainerAttempt, attempts: readonly TrainerAttempt[]): TrainerAttempt[] {
  const key = a.retry && !a.isDNF ? caseKey(a) : null;
  if (key === null) return [];
  const turns = written(a);
  const out: TrainerAttempt[] = [];
  const end = attempts.findIndex((x) => x.id === a.id);
  for (let i = (end < 0 ? attempts.length : end) - 1; i >= 0; i--) {
    const x = attempts[i];
    if (x.type !== a.type) continue;
    if (x.isDNF || x.hintUsed || caseKey(x) !== key || written(x) !== turns) break;
    out.push(x);
    if (!x.retry) break;
  }
  return out;
}

/** So many stops at one turn of known turns are the hands: 88 % in the made-up solvers of the doc, twice only 67 %. */
export const HANDS = 3;

export interface StopStory {
  /** once: no cause. again: the same turn a second time. hands: as often as it takes. gone: these very turns had one, and now have none. */
  kind: "once" | "again" | "hands" | "gone";
  stop: Stop | null;
  /** The first try with these turns. */
  first: TrainerAttempt;
}

/** `attempts`: oldest first, with or without `a`. Null: no stop, now or before. */
export function stopStory(a: TrainerAttempt, attempts: readonly TrainerAttempt[], maxMs: number): StopStory | null {
  if (a.isDNF || a.follow) return null;
  const long = (x: TrainerAttempt) => {
    const s = stopOf(x);
    return s && s.ms > maxMs ? s : null;
  };
  const before = knownBefore(a, attempts);
  const stop = long(a);
  if (!stop) return before.length && long(before[0]) ? { kind: "gone", stop: null, first: before.at(-1)! } : null;
  let n = 1;
  for (const x of before) {
    const s = long(x);
    if (!s || s.beforeMove !== stop.beforeMove || s.inside !== stop.inside) break;
    n++;
  }
  return { kind: n >= HANDS ? "hands" : n > 1 ? "again" : "once", stop, first: before[n - 2] ?? a };
}

/** The first tries whose stop turned out to be the hands: they were planned, so for the length they count. */
export function heldUpByHands(attempts: readonly TrainerAttempt[], maxMs: number): Set<string> {
  const out = new Set<string>();
  for (const a of attempts) {
    if (!a.retry || (a.longestPauseMs ?? 0) <= maxMs) continue;
    const s = stopStory(a, attempts, maxMs);
    if (s?.kind === "hands" && !s.first.retry) out.add(s.first.id);
  }
  return out;
}
