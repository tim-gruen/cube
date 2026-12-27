/**
 * What is done in a check-up, in which order, and with which cases.
 *
 *   1. CROSSES crosses, planned without a clock, turned with closed eyes. All
 *      6 moves long, the usual length. The first is to get used to it.
 *   2. SETS F2Ls, each REPS times in a row, so that nothing is left to find.
 *   3. CASES last-layer cases on the screen, each twice in a row: once as a
 *      surprise, once known.
 *
 * Cases are drawn at random among those of USUAL difficulty: an F2L whose good
 * solutions add up to the usual number of turns, last-layer algorithms of
 * usual length. So two check-ups are equally hard without sharing a case.
 *
 * How many of each: the simulation in docs/coach/08-check-up.md.
 *
 * Pure but for the random states.
 */

import { type Frame, type State, applyMoves, checks, encodeState, unreframe } from "@wodzik/cubecore/core";
import { SCRAMBLE_PRESETS, randomState } from "@wodzik/cubecore/solve";
import { alikeCase } from "../algDrill/alikes";
import { casesOf, meanLength } from "../coach/cases";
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

/** An F2L of usual difficulty, no pair in yet. */
export function drawF2l(frame: Frame, random: () => number = Math.random): State {
  let nearest: { v: State; off: number } | null = null;
  for (let i = 0; i < 200; i++) {
    const v = randomState({ solved: SCRAMBLE_PRESETS.f2l.solved, random });
    if (checks.solvedPairs(v).length) continue;
    const turns = f2lTurns(v);
    if (turns === null) continue;
    const off = Math.abs(turns - USUAL_TURNS);
    if (!nearest || off < nearest.off) nearest = { v, off };
    if (off <= TURNS_OFF) break;
  }
  return unreframe(nearest!.v, frame);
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

/** Seconds each attempt takes, scramble and thinking included: for "about 6 minutes left". A script that turns every 170 ms and hardly thinks takes 12, 13 and 4; the rest is planning and reading, estimated. */
export const SECONDS: Record<TaskId, number> = { cross: 27, f2l: 21, ll: 6 };
/** "1 minute is left", "7 minutes are left". */
export const leftText = (run: Pick<Run, "trials" | "ll">): string => ((n) => (n === 1 ? "1 minute is left" : `${n} minutes are left`))(minutesLeft(run));
export function minutesLeft(run: Pick<Run, "trials" | "ll"> | null): number {
  const n = (task: TaskId) => (run ? of(run, task).length : 0);
  const cases = run ? run.ll.length : PER_KIND * 2;
  return Math.max(1, Math.round(((CROSSES - n("cross")) * SECONDS.cross + (SETS * REPS - n("f2l")) * SECONDS.f2l + (cases * 2 - n("ll")) * SECONDS.ll) / 60));
}
