/**
 * Prints random crosses with their coached solutions, to read them as a
 * speedcuber would when tuning logic/crossCoach/effort.ts, and the timings
 * through the real solver worker.
 *
 *   bun scripts/cross-coach-samples.ts [count = 20] [seed = 1]
 */

import { FRAMES, formatAlg, frameFor, solvedState } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import { cubecoreSolver } from "../src/services/cubecoreSolver";
import { coachCross } from "../src/services/crossCoach";

const count = Number(process.argv[2] ?? 20);
const seed = Number(process.argv[3] ?? 1);
const frame = frameFor("U", "F"); // white down, green front
const solver = cubecoreSolver();

let t = performance.now();
await coachCross((await solver.stageScramble({ stage: CFOP_TRAINERS.cross(), length: 3, frame, seed, from: solvedState() }))!.state, frame);
console.log(`first case (worker start, tables): ${Math.round(performance.now() - t)} ms\n`);

const times: number[] = [];
for (let i = 0; i < count; i++) {
  const { state, moves } = await solver.randomScramble({ seed: seed * 1000 + i });
  t = performance.now();
  const solutions = await coachCross(state, frame);
  times.push(performance.now() - t);
  console.log(`#${i + 1}  ${formatAlg(moves)}   (white top, green front; solve with white down, green front)`);
  for (const s of solutions) {
    console.log(`  ${s.effort.toFixed(2).padStart(5)}  +${s.over}  ${s.alg.padEnd(26)} ${s.reasons.join("; ")}`);
    if (s === solutions[0]) for (const step of s.steps) console.log(`              ${s.tokens.slice(step.from, step.to).join(" ").padEnd(14)} ${step.label}`);
    if (s.otherFront) console.log(`              ${s.otherFront.rotation} (${s.otherFront.colour} front, ${FRAMES[s.otherFront.frameId].face.F}): ${s.otherFront.alg}  ${s.otherFront.effort.toFixed(2)}`);
  }
  console.log();
}
times.sort((a, b) => a - b);
console.log(`warm: median ${times[times.length >> 1].toFixed(0)} ms, slowest ${times[times.length - 1].toFixed(0)} ms`);
solver.terminate();
