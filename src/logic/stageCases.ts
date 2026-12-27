/**
 * A case for a step: a cube whose step takes exactly so many turns at best,
 * drawn as cubecore's own stageScramble draws it. Only the state: the way to it
 * is the two-phase solver's, which works elsewhere (services/cubecoreSolver).
 *
 * Pure (random).
 */

import { type AnyStageDef, type Frame, type State, isLseStage, unreframe } from "@wodzik/cubecore/core";
import { lseSolver, randomState, stageSolver } from "@wodzik/cubecore/solve";

/** Null: no case of that length found. */
export function drawCase(stage: AnyStageDef, length: number, frame?: Frame, random: () => number = Math.random): State | null {
  if (isLseStage(stage)) return lseSolver(stage).sampleState(length, random, frame);
  const solver = stageSolver(stage);
  // A rare length can be missed once; one that does not exist is missed every time.
  for (let misses = 0; misses < 3; misses++) {
    let state: State | null;
    if (stage.neutral) state = solver.sampleState(length, random);
    else {
      const place = solver.sample(length, random);
      state = place && randomState({ place, random });
    }
    if (!state) continue;
    const seen = frame ? unreframe(state, frame) : state;
    if (solver.distance(seen, { frame }) === length) return seen;
  }
  return null;
}
