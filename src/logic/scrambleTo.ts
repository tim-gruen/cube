/**
 * A scramble for a cube that was scrambled by hand, without the solver.
 *
 * A stored solve is read again and again from its scramble, so it has to lead
 * to where the solve began. The solver finds a short one, but a solve may be
 * over before it has answered. Until then: the turns made, if the cube was
 * solved before them; else the solve backwards, which leads there from the
 * solved cube. Neither fits only when the solve was stopped before the cube
 * was solved; the turns made are kept then, for the solver to replace.
 */

import { type State, applyMoves, formatAlg, invert, parseAlg, solvedState, statesEqual } from "@wodzik/cubecore/core";

export function scrambleTo(state: State, performed: string, solve: readonly string[]): string {
  const leads = (alg: string) => statesEqual(applyMoves(solvedState(), alg), state);
  if (leads(performed)) return performed;
  const backwards = formatAlg(invert(parseAlg(solve.join(" "))));
  return leads(backwards) ? backwards : performed;
}
