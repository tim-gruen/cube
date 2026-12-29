/**
 * Whole solves for the cross: a scramble whose shortest cross has a given
 * number of turns, as long to plan as wanted, solved to the end. The Cross
 * exercises stop after the cross or its pairs; here the plan has to hold with a
 * solve behind it.
 *
 * THE SCRAMBLE IS A FAIR ONE. The places of the four cross edges are drawn
 * from all 190 080, every one of the asked length equally likely (crossTable).
 * All other pieces are then drawn as in any random cube (cubecore randomState).
 * So it is a random cube among those with such a cross: F2L and last layer are
 * neither easier nor known. No short scramble (shortScramble.ts) here: after a
 * solve the cube is solved, and few turns would leave the rest unmixed.
 *
 * WHAT IS READ OF THE SOLVE is what the exercise is for: the cross's turns
 * against the shortest, whether it ran without a stop, and the wait before the
 * first pair (firstPair.ts, the trainer's own rules, so both pages mean the
 * same by a stop).
 *
 * These solves are no measure of speed: unlimited time to plan, and a cross
 * that was picked. SolveRecord.crossPractice marks them, and whatever compares
 * times or crosses leaves them out (services/coachData coachSolves).
 *
 * Pure.
 */

import { type Face, type Frame, type State, applyMoves, checks, encodeState, isSolved, reframe, solvedState, unreframe, view } from "@wodzik/cubecore/core";
import { randomState } from "@wodzik/cubecore/solve";
import type { SolveRecord } from "../../types/solve";
import { crossKey, readCross } from "../crossCoach/crossModel";
import { median } from "../insights/baselines";
import { BOTTOM_COLOURS, frameForBottom } from "../trainerCatalog";
import { longestPause } from "./execution";
import { GOAL_WAIT_MS, pairText, readFirstPair, whereWasThePair } from "./firstPair";
import { pickMixedLevel } from "./mixed";
import { DEFAULT_PASS_MARK } from "./passMark";
import { crossTable } from "./shortScramble";

// ─── which cross ───

/** One length, one of two, or as often as in real scrambles. */
export const LENGTH_CHOICES = ["1", "2", "3", "4", "5", "6", "7", "8", "4-5", "5-6", "6-7", "7-8", "mixed"] as const;
export type LengthChoice = (typeof LENGTH_CHOICES)[number];
export const isLengthChoice = (x: unknown): x is LengthChoice => LENGTH_CHOICES.includes(x as LengthChoice);

const lengthsOf = (c: LengthChoice): number[] => (c === "mixed" ? [] : c.split("-").map(Number));
/** For the list of choices and the line that says it is on, after "Cross: ": "6 turns", "5 or 6 turns". */
export const choiceText = (c: LengthChoice): string => (c === "mixed" ? "any length" : `${lengthsOf(c).join(" or ")} ${c === "1" ? "turn" : "turns"}`);
export const fitsChoice = (length: number, c: LengthChoice): boolean => (c === "mixed" ? length > 0 : lengthsOf(c).includes(length));

export function drawLength(c: LengthChoice, random: () => number = Math.random): number {
  const from = lengthsOf(c);
  return from.length ? from[Math.floor(random() * from.length)] : pickMixedLevel("cross", random)!;
}

/** The fewest turns that solve the cross on `frame`'s bottom; null: not a whole cube. */
export function crossOptimum(state: State, frame: Frame): number | null {
  const at = readCross(reframe(state, frame));
  return at && crossTable().distance[crossKey(at)];
}

/** A random cube among those whose cross takes exactly `length` turns. */
export function stateWithCross(length: number, frame: Frame, random: () => number = Math.random): State {
  const all = crossTable().byLength[length];
  if (!all?.length) throw new Error(`No cross of ${length} turns`);
  const cross = all[Math.floor(random() * all.length)];
  // the edges of the bottom layer are 4 to 7 in cubecore's order
  return unreframe(randomState({ place: { pieces: new Map(cross.map((v, i) => [{ kind: "edge" as const, id: 4 + i }, v])) }, random }), frame);
}

// ─── the mark ───

export interface CrossPractice {
  /** The shortest cross of the scramble that was really solved; 0: set up by hand with the cross done. */
  length: number;
  /** Its colour, as the face that goes down. */
  face: Face;
}
/** For the record. */
export const practiceOf = (start: State, face: Face): CrossPractice => ({ length: crossOptimum(start, frameForBottom(face)) ?? 0, face });

// ─── what it was like ───

export interface CrossRead {
  length: number;
  moves: number;
  /** Turns more than the shortest; null: the pair went in with the cross, whose turns are then those of both. */
  over: number | null;
  /** The longest stop in the cross, 0 when it ran through. */
  stopMs: number;
  /** From the cross to the first pair; null: the pair went in with it. */
  waitMs: number | null;
  /** Which one it was: "the green-red pair". */
  pair: string;
  /** Where the pair was when the cross was done, in a sentence; null: can't be told. */
  where: string | null;
}
/** "colour": the cross was built on another colour. Null: no turns are known, or some are missing. */
export type CrossReading = CrossRead | "colour" | null;

type Solved = Pick<SolveRecord, "scramble" | "moves" | "crossPractice">;
const read = new WeakMap<object, CrossReading>();
/** Kept by the record's moves: the tally asks for the same solves every time. */
export function readCrossSolve(rec: Solved): CrossReading {
  const known = read.get(rec.moves);
  if (known !== undefined) return known;
  let now: CrossReading = null;
  try {
    now = readNow(rec);
  } catch {
    // a scramble that is no list of turns
  }
  read.set(rec.moves, now);
  return now;
}

function readNow({ scramble, moves, crossPractice: p }: Solved): CrossReading {
  if (!p?.length || !moves.length) return null;
  const start = applyMoves(solvedState(), scramble);
  const mine = frameForBottom(p.face);
  const others = BOTTOM_COLOURS.filter(([f]) => f !== p.face).map(([f]) => frameForBottom(f));
  const withPair = (s: State, f: Frame) => {
    const held = view(s, f);
    return checks.crossSolved(held) && checks.solvedPairs(held).length > 0;
  };
  let end = -1;
  let colour = false;
  let at = start;
  moves.forEach((m, i) => {
    at = applyMoves(at, m.move);
    if (end >= 0 || colour) return;
    if (withPair(at, mine)) end = i + 1;
    else colour = others.some((f) => withPair(at, f));
  });
  // turns that never arrived: whatever would be said is not what happened
  if (!isSolved(at)) return null;
  if (colour) return "colour";
  const upTo = moves.slice(0, end);
  const pair = readFirstPair(upTo, start, mine);
  if (!pair) return null;
  const stop = longestPause(upTo.slice(0, pair.crossTurns))?.ms ?? 0;
  return {
    length: p.length,
    moves: pair.crossMoves,
    over: pair.waitMs === null ? null : Math.max(0, pair.crossMoves - p.length),
    stopMs: stop > DEFAULT_PASS_MARK.maxPauseMs ? stop : 0,
    waitMs: pair.waitMs,
    pair: pairText({ firstPair: pair, frameId: mine.id }),
    where: whereWasThePair({ firstPair: pair, frameId: mine.id, caseState: encodeState(start) ?? undefined, moves: upTo }),
  };
}

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const turns = (n: number) => `${n} ${n === 1 ? "turn" : "turns"}`;

/** The solve in two sentences, and one thing for the next one. */
export function crossWords(r: CrossReading): { what: string; next: string | null } | null {
  if (r === null) return null;
  if (r === "colour") return { what: "The cross was on another colour than your scramble was made for.", next: null };
  const eyes = "Before you start, go through all of the cross with your eyes closed. You have the time.";
  const flow = r.stopMs ? `with a stop of ${s1(r.stopMs)}` : "without a stop";
  if (r.over === null) return { what: `Cross and ${r.pair} in one, ${turns(r.moves)}, ${flow}.`, next: r.stopMs ? eyes : null };
  const length = r.over === 0 ? "the shortest there is" : r.over === 1 ? "one more than needed" : `${r.length} would do`;
  const wait = r.waitMs ?? 0;
  const pair = wait <= GOAL_WAIT_MS ? `Then ${r.pair} right after it, ${s1(wait)}.` : `Then ${s1(wait)} to ${r.pair}.`;
  // the pair can only be planned once the whole cross is, so the cross comes first
  const next = r.stopMs
    ? eyes
    : r.over >= 2
      ? `Look for the cross in ${r.length} before you turn. You have the time.`
      : wait > GOAL_WAIT_MS
        ? `${r.where ? `${r.where} ` : ""}Next time find the pair before your first turn.`
        : null;
  return { what: `Cross in ${turns(r.moves)}, ${length}, ${flow}. ${pair}`, next };
}

// ─── over the last ones ───

export const TALLY_OF = 50;
interface Line {
  n: number;
  /** Of the solves whose cross could be read. */
  read: number;
  /** Turns over the shortest, on average. */
  over: number | null;
  /** The usual wait before the first pair. */
  waitMs: number | null;
  timeMs: number;
}
export interface CrossTally extends Line {
  /** The usual time to plan; null: not known. */
  planMs: number | null;
  /** Crosses without a stop. */
  flowing: number;
  lengths: (Line & { length: number })[];
}
const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null);

type Counted = Solved & Pick<SolveRecord, "timeMs" | "planMs" | "endedAt" | "excluded" | "isDNF">;
/** The last ones of all sessions, on this cross colour; null: none yet. */
export function crossTally(solves: readonly Counted[], face: Face): CrossTally | null {
  const mine = solves
    .filter((s) => s.crossPractice?.face === face && s.crossPractice.length > 0 && !s.excluded && !s.isDNF)
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, TALLY_OF)
    .map((s) => ({ timeMs: s.timeMs, planMs: s.planMs, length: s.crossPractice!.length, r: readCrossSolve(s) }));
  if (!mine.length) return null;
  const readOf = (xs: typeof mine) => xs.flatMap((x) => (x.r && x.r !== "colour" ? [x.r] : []));
  const line = (xs: typeof mine): Line => {
    const rs = readOf(xs);
    const waits = rs.flatMap((r) => r.waitMs ?? []);
    return { n: xs.length, read: rs.length, over: mean(rs.flatMap((r) => r.over ?? [])), waitMs: waits.length ? median(waits) : null, timeMs: mean(xs.map((x) => x.timeMs))! };
  };
  const lengths = [...new Set(mine.map((x) => x.length))].sort((a, b) => a - b);
  const plans = mine.flatMap((x) => x.planMs ?? []);
  return { ...line(mine), planMs: plans.length ? median(plans) : null, flowing: readOf(mine).filter((r) => !r.stopMs).length, lengths: lengths.map((length) => ({ length, ...line(mine.filter((x) => x.length === length)) })) };
}
