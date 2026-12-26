/**
 * Every cross solution of optimal length and one move over it, from a solver
 * that only knows optimal ones (cubecore's stageSolve).
 *
 * How: along a solution of optimal + 1 moves the distance to the cross falls
 * by one on every move but one, which leaves it unchanged. So each is an
 * optimal start, one such neutral move, and an optimal finish from there. The
 * starts and the neutral moves are found by asking the distance of every
 * position next to the ones reached so far (tens to hundreds of short
 * questions, each a table lookup in the worker), the finishes by solving
 * from there. No second table and no search on the main thread. More
 * slack would need the same around every near-optimal position, for thousands
 * of solutions no one would read, so it stops at one.
 *
 * Then what is not a solution of its own goes (distinctSolutions): one with a
 * move that could be left out or merged, and the same moves in another order
 * where the order makes no difference to the cross.
 */

import { type Move, type State, applyMove } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import type { SolverClient } from "@wodzik/cubecore/solve";
import { type CrossState, MOVES, crossKey, faceOf, isCrossDone, isOpposite, moveIndex, readCross, sameCross, turn, turnAll } from "./crossModel";

export type CrossSolver = Pick<SolverClient, "stageSolve" | "stageDistance">;

export interface Candidates {
  start: CrossState;
  optimal: number;
  /** Move indices (crossModel), held letters; complete for their lengths. */
  solutions: number[][];
}

const ALL = 100_000;
/** Questions sent at once: between batches an abort takes effect and the page gets its turn. */
const BATCH = 150;

/**
 * Lets the page breathe during long loops here (an 8-move cross has thousands
 * of candidates): `await pace()` in the loop gives up the thread, and notices
 * an abort, once a few milliseconds are used up.
 */
export function pacer(signal?: AbortSignal): () => Promise<void> | undefined {
  let since = performance.now();
  return () => {
    if (performance.now() - since < SLICE_MS) return undefined;
    return new Promise<void>((resume) => setTimeout(resume)).then(() => {
      signal?.throwIfAborted();
      since = performance.now();
    });
  };
}
const SLICE_MS = 8;

async function inBatches<T, R>(items: readonly T[], ask: (item: T) => Promise<R>, signal?: AbortSignal): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += BATCH) {
    out.push(...(await Promise.all(items.slice(i, i + BATCH).map(ask))));
    signal?.throwIfAborted();
  }
  return out;
}

/** No two turns of a face in a row, and opposite faces in one order only (U D, not D U), as the solver writes them. */
export function isTidy(moves: readonly number[]): boolean {
  return moves.every((m, i) => {
    if (!i) return true;
    const face = faceOf(m);
    const last = faceOf(moves[i - 1]);
    return face !== last && face !== last - 3;
  });
}

/** `held`: the cube as held (cross on D). Null when it is no such state. */
export async function crossCandidates(held: State, solver: CrossSolver, options: { slack?: number; signal?: AbortSignal } = {}): Promise<Candidates | null> {
  const { signal } = options;
  const start = readCross(held);
  if (!start) return null;
  if (isCrossDone(start)) return { start, optimal: 0, solutions: [] };
  const stage = CFOP_TRAINERS.cross();
  const solveAll = async (state: State): Promise<number[][]> => (await solver.stageSolve(stage, state, { all: true, limit: ALL })).map((s: Move[]) => s.map(moveIndex));

  if ((options.slack ?? 1) < 1) {
    const solutions = await solveAll(held);
    signal?.throwIfAborted();
    return { start, optimal: solutions[0].length, solutions };
  }

  // Layer by layer from the start, every position from which the cross is as near as it can be by then.
  // (Not read off the optimal solutions: the solver writes R L but never L R, so the position after L would be missing.)
  interface Position {
    state: State;
    cross: CrossState;
    /** Every optimal way here. */
    starts: number[][];
  }
  const optimal = await solver.stageDistance(stage, held);
  signal?.throwIfAborted();
  const distance = new Map([[crossKey(start), optimal]]);
  const states = new Map<number, State>();
  const neutral: { from: Position; move: number; key: number }[] = [];
  const solutions: number[][] = [];
  let layer = new Map<number, Position>([[crossKey(start), { state: held, cross: start, starts: [[]] }]]);
  for (let left = optimal; left > 0; left--) {
    const steps: { from: Position; move: number; cross: CrossState; key: number }[] = [];
    const asked = new Map<number, State>();
    for (const from of layer.values()) {
      for (let move = 0; move < MOVES.length; move++) {
        const cross = turn(from.cross, move);
        if (sameCross(cross, from.cross)) continue; // turns no cross edge
        const key = crossKey(cross);
        steps.push({ from, move, cross, key });
        if (!distance.has(key) && !asked.has(key)) asked.set(key, applyMove(from.state, MOVES[move]));
      }
    }
    const questions = [...asked];
    const answers = await inBatches(questions, ([, state]) => solver.stageDistance(stage, state), signal);
    questions.forEach(([key, state], i) => {
      distance.set(key, answers[i]);
      states.set(key, state);
    });
    const nearer = new Map<number, Position>();
    for (const { from, move, cross, key } of steps) {
      if (distance.get(key) === left) neutral.push({ from, move, key });
      if (distance.get(key) !== left - 1) continue;
      let to = nearer.get(key);
      if (!to) nearer.set(key, (to = { state: states.get(key)!, cross, starts: [] }));
      for (const before of from.starts) if (isTidy([...before.slice(-1), move])) to.starts.push([...before, move]);
    }
    layer = nearer;
  }
  for (const done of layer.values()) solutions.push(...done.starts);

  const targets = [...new Set(neutral.map((s) => s.key))];
  const finishes = new Map<number, number[][]>();
  const solved = await inBatches(targets, (key) => solveAll(key === crossKey(start) ? held : states.get(key)!), signal);
  targets.forEach((key, i) => finishes.set(key, solved[i]));

  const pace = pacer(signal);
  for (const { from, move, key } of neutral) {
    await pace();
    for (const before of from.starts) {
      for (const after of finishes.get(key)!) {
        const solution = [...before, move, ...after];
        if (isTidy(solution)) solutions.push(solution); // each has one neutral move, so it comes up once
      }
    }
  }
  return { start, optimal, solutions };
}

/** Opposite pairs written the solver's way round. */
function tidyOrder(moves: readonly number[]): number[] {
  const out = [...moves];
  for (let i = 1; i < out.length; i++) if (faceOf(out[i]) === faceOf(out[i - 1]) - 3) [out[i - 1], out[i]] = [out[i], out[i - 1]];
  return out;
}

/**
 * Solutions grouped so that each group is one idea in its possible turning
 * orders, without padded ones. `solutions` must be complete for its lengths
 * (as crossCandidates returns them): orders are linked by looking each other up.
 */
export async function distinctSolutions(start: CrossState, solutions: readonly number[][], signal?: AbortSignal): Promise<number[][][]> {
  const pace = pacer(signal);
  const index = new Map(solutions.map((s, i) => [s.join(), i]));
  const parent = solutions.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const padded = new Set<number>();
  const shortest = Math.min(...solutions.map((s) => s.length));

  for (const [i, solution] of solutions.entries()) {
    await pace();
    if (solution.length > shortest && solution.some((_, k) => isCrossDone(turnAll(start, solution.filter((_, j) => j !== k))))) padded.add(i);
    // Opposite pairs can be read either way round before looking for turns to swap.
    const readings = [solution];
    for (let k = 1; k < solution.length; k++) {
      if (!isOpposite(solution[k - 1], solution[k])) continue;
      const other = [...solution];
      [other[k - 1], other[k]] = [other[k], other[k - 1]];
      readings.push(other);
    }
    for (const reading of readings) {
      let at = start;
      for (let k = 1; k < reading.length; k++) {
        const a = reading[k - 1];
        const b = reading[k];
        if (sameCross(turn(turn(at, a), b), turn(turn(at, b), a))) {
          const swapped = [...reading];
          swapped[k - 1] = b;
          swapped[k] = a;
          const j = index.get(tidyOrder(swapped).join());
          if (j !== undefined) parent[root(i)] = root(j);
          // The swap brought two turns of one face together: they were one move all along.
          else padded.add(i);
        }
        at = turn(at, a);
      }
    }
  }

  const dropped = new Set([...padded].map(root));
  const groups = new Map<number, number[][]>();
  solutions.forEach((s, i) => {
    const r = root(i);
    if (dropped.has(r)) return;
    const group = groups.get(r);
    if (group) group.push(s);
    else groups.set(r, [s]);
  });
  return [...groups.values()];
}
