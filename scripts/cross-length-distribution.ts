/**
 * How often each optimal length comes up when the cube is really random, for
 * one fixed colour: the weights behind "Mixed, like real solves"
 * (src/logic/crossTraining/mixed.ts).
 *
 * The cross is counted exactly (every one of its 190 080 positions, breadth
 * first; the test beside mixed.ts does that too). XCross and XXCross are
 * sampled from random states.
 *
 *   bun scripts/cross-length-distribution.ts [xcross samples] [xxcross samples]
 */
import { randomState, stageSolver } from "@wodzik/cubecore/solve";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";

const [nx = 5000, nxx = 500] = process.argv.slice(2).map(Number);
for (const [name, def, n] of [
  ["cross", CFOP_TRAINERS.cross(), 20000],
  ["xcross FR", CFOP_TRAINERS.xcross("FR"), nx],
  ["xxcross FR+FL", CFOP_TRAINERS.xxcross("FR", "FL"), nxx],
  ["xxcross FR+BL", CFOP_TRAINERS.xxcross("FR", "BL"), nxx],
] as const) {
  const solver = stageSolver(def as never);
  const counts: Record<number, number> = {};
  const t = performance.now();
  for (let i = 0; i < n; i++) {
    const d = solver.distance(randomState());
    counts[d] = (counts[d] ?? 0) + 1;
  }
  console.log(name, n, counts, `${((performance.now() - t) / n).toFixed(1)} ms each`);
}
