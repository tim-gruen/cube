/**
 * cubecore's solver, for the whole app, in two workers started on first use:
 * cubecore's own finds ways between two states (scrambles), ours knows the
 * steps (stageSolve.worker: distances, shortest ways, cases). So a scramble
 * does not wait for the tables of an XCross. To the callers it is one solver.
 */

import { type State, solvedState } from "@wodzik/cubecore/core";
import { type SolverClient, createSolverWorker, solverClient } from "@wodzik/cubecore/solve";

let client: SolverClient | null = null;

function start(): SolverClient {
  const ways = createSolverWorker();
  // Both at once: after a new version is out, a page still open would not find the file any more.
  const steps = solverClient(new Worker(new URL("./stageSolve.worker.ts", import.meta.url), { type: "module" }) as never);
  return {
    ...ways,
    warmUp: (stages = []) => (stages.length ? steps.warmUp(stages) : ways.warmUp()),
    stageSolve: steps.stageSolve,
    stageDistance: steps.stageDistance,
    stageScramble: async (o) => {
      for (let i = 0; i < 3; i++) {
        const state = (await steps.stageScramble(o)) as unknown as State | null;
        if (!state) return null;
        const { from, maxLength } = o;
        const moves = await ways.solveBetween(from ?? solvedState(), state, { maxLength });
        if (moves?.length) return { moves, state };
      }
      return null;
    },
    terminate: () => {
      ways.terminate();
      steps.terminate();
      client = null;
    },
  };
}

export function cubecoreSolver(): SolverClient {
  client ??= start();
  return client;
}
