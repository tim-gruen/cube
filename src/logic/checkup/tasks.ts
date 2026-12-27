/**
 * What is done in a check-up, in which order, and with which cases.
 *
 *   1. CROSSES crosses, planned without a clock, turned with closed eyes. All
 *      6 moves long, the usual length. The first is to get used to it.
 *   2. SETS F2Ls, each REPS times in a row, so that nothing is left to find.
 *   3. CASES last-layer cases on the screen, each twice in a row: once as a
 *      surprise, once known. Left out where the solves already show that the
 *      last layer cannot be the limit.
 *
 * Cases are drawn at random among those of USUAL difficulty: an F2L whose good
 * solutions add up to the usual number of turns, last-layer algorithms of
 * usual length. So two check-ups are equally hard without sharing a case.
 *
 * How many of each: the simulation in docs/coach/08-check-up.md.
 *
 * Pure but for the random states.
 */

import { type Frame, type State, applyMoves, checks, encodeState, formatAlg, solvedState } from "@wodzik/cubecore/core";
import { alikeCase } from "../algDrill/alikes";
import { casesOf, meanLength } from "../coach/cases";
import { CROSS_HOME, MOVES, crossKey, isCrossDone, turn } from "../crossCoach/crossModel";
import { crossTable, follows, joined, varied } from "../crossTraining/shortScramble";
import { goodSolution } from "../f2lPatterns/good";
import type { LastLayerCase, Run, TaskId, Trial } from "./types";

export const CROSS_LENGTH = 6;
export const CROSSES = 7;
/** Of them, at the start, not counted. */
export const CROSS_WARMUP = 1;
export const SETS = 3;
export const REPS = 6;
/** So many OLLs and as many PLLs. */
export const PER_KIND = 4;
/** Turns of an F2L by good solutions, the shortest pair first: the middle of random ones (checkup.test.ts), and how far off is still usual. */
export const USUAL_TURNS = 28;
export const TURNS_OFF = 1;
/** Moves an algorithm may be longer or shorter than the mean of its set. */
const LENGTH_OFF = 2;

/** What seeing nothing takes: the turns when the shortest pair is always next. */
export function f2lTurns(v: State): number | null {
  let turns = 0;
  for (let k = 0; k < 4 && !checks.f2lSolved(v); k++) {
    const best = checks.SLOTS.flatMap((s) => goodSolution(v, s) ?? []).sort((a, b) => a.turns - b.turns)[0];
    if (!best) return null;
    turns += best.turns;
    v = applyMoves(v, best.tokens.join(" "));
  }
  return checks.f2lSolved(v) ? turns : null;
}

/** Turns of the way to an F2L: a random walk, then the shortest way that puts the cross back. 13 is about as far as an F2L usually is from solved. */
const WALK = 8;
const WAY_TURNS = [11, 13] as const;
/**
 * A scramble that breaks up an F2L and leaves the cross in. What it does to the
 * F2L is the same whatever the last layer is, so the same turns bring back the
 * same F2L after every attempt, in 13 turns instead of 20.
 */
function f2lWay(random: () => number): number[] {
  const { distance } = crossTable();
  for (;;) {
    const way: number[] = [];
    let at = CROSS_HOME;
    const add = (m: number) => {
      way.push(m);
      at = turn(at, m);
    };
    while (way.length < WALK) {
      const m = Math.floor(random() * 18);
      if (follows(way, m)) add(m);
    }
    for (;;) {
      const left = distance[crossKey(at)];
      const closer = left ? MOVES.flatMap((_, m) => (follows(way, m) && distance[crossKey(turn(at, m))] < left ? [m] : [])) : [];
      if (!closer.length || way.length + left > WAY_TURNS[1]) break;
      add(closer[Math.floor(random() * closer.length)]);
    }
    if (isCrossDone(at) && way.length >= WAY_TURNS[0] && varied(way)) return way;
  }
}

/** An F2L of usual difficulty, no pair in yet, and the way to it from any solved F2L. */
export function drawF2l(frame: Frame, random: () => number = Math.random): { state: State; way: string } {
  let nearest: { way: number[]; off: number } | null = null;
  for (let i = 0; i < 300; i++) {
    const way = f2lWay(random);
    const v = applyMoves(solvedState(), way.map((m) => MOVES[m]));
    // a pair already joined comes more often after few turns than on a mixed cube, and is easily seen
    if (checks.solvedPairs(v).length || joined(v).pairs) continue;
    const turns = f2lTurns(v);
    if (turns === null) continue;
    const off = Math.abs(turns - USUAL_TURNS);
    if (!nearest || off < nearest.off) nearest = { way, off };
    if (off <= TURNS_OFF) break;
  }
  const moves = nearest!.way.map((m) => ({ ...MOVES[m], family: frame.face[MOVES[m].family as "U"] }));
  return { state: applyMoves(solvedState(), moves), way: formatAlg(moves) };
}

/** Last-layer cases of usual length, none twice, those of `seen` only when there are no others. */
export function drawLastLayer(frame: Frame, seen: ReadonlySet<string> = new Set(), random: () => number = Math.random): LastLayerCase[] {
  return (["oll", "pll"] as const).flatMap((kind) => {
    const mean = meanLength(kind);
    const usual = casesOf(kind).filter((c) => Math.abs(c.length - mean) <= LENGTH_OFF);
    const order = usual.map((c) => ({ name: c.name, rank: (seen.has(`${kind}:${c.name}`) ? 1 : 0) + random() })).sort((a, b) => a.rank - b.rank);
    return order.slice(0, PER_KIND).map(({ name }) => ({ kind, name, state: encodeState(alikeCase(kind, [name], frame, random).state)! }));
  });
}

export const caseKeys = (run: Pick<Run, "ll">): string[] => run.ll.map((c) => `${c.kind}:${c.name}`);

export type Next = { task: "cross"; n: number } | { task: "f2l"; set: number; rep: number } | { task: "ll"; case: number; again: boolean };

const of = <T extends TaskId>(run: Pick<Run, "trials">, task: T) => run.trials.filter((t): t is Extract<Trial, { task: T }> => t.task === task);

/** The attempt that comes next; null: that was all. */
export function nextOf(run: Pick<Run, "trials" | "ll">): Next | null {
  const crosses = of(run, "cross").length;
  if (crosses < CROSSES) return { task: "cross", n: crosses };
  const f2ls = of(run, "f2l").length;
  if (f2ls < SETS * REPS) return { task: "f2l", set: Math.floor(f2ls / REPS), rep: f2ls % REPS };
  const ll = of(run, "ll").length;
  if (ll < run.ll.length * 2) return { task: "ll", case: ll >> 1, again: ll % 2 === 1 };
  return null;
}

/** Known by heart lasts no longer than this. */
const FORGOTTEN_MS = 5 * 60_000;
/** Gone on with after a break: what was half known is begun again. */
export function resumed(run: Run, now: number): Run {
  const last = run.trials.at(-1);
  const next = nextOf(run);
  if (!last || !next || now - last.at < FORGOTTEN_MS) return run;
  const half = next.task === "f2l" ? next.rep : next.task === "ll" && next.again ? 1 : 0;
  return half ? { ...run, trials: run.trials.slice(0, -half) } : run;
}

/**
 * Seconds each attempt takes, for "about 6 minutes left". Played through in the
 * app: 10 s of planning, 1.5 s of reading before each scramble, scrambles at
 * 0.4 s a turn, F2Ls from 9 s down to 5.3 s.
 */
export const SECONDS: Record<TaskId, number> = { cross: 18, f2l: 16, ll: 5 };
/** "1 minute is left", "7 minutes are left". */
export const leftText = (run: Pick<Run, "trials" | "ll">): string => ((n) => (n === 1 ? "1 minute is left" : `${n} minutes are left`))(minutesLeft(run));
export function minutesLeft(run: Pick<Run, "trials" | "ll"> | null): number {
  const n = (task: TaskId) => (run ? of(run, task).length : 0);
  // before it is begun: without the last layer, which most do not need
  const cases = run ? run.ll.length : 0;
  return Math.max(1, Math.round(((CROSSES - n("cross")) * SECONDS.cross + (SETS * REPS - n("f2l")) * SECONDS.f2l + (cases * 2 - n("ll")) * SECONDS.ll) / 60));
}
