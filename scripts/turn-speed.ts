/**
 * Where the user's own turning and the finger model (logic/crossCoach/effort.ts)
 * disagree most, for reviewing the model's weights BY HAND. Reads a backup
 * file; prints times of sequences only, no solves. Never commit the backup.
 *
 *   bun scripts/turn-speed.ts <backup.json> [sequences = 30]
 *
 * One person's times cannot say whether the model is wrong or the fingertrick
 * is slow. Reasons to suspect the model: experienced solvers do not find it
 * slow either way, its mirror image is off as well, or everything after the
 * same turn is.
 */

import { readFileSync } from "node:fs";
import { sequenceTimes, turnSpeed, type SequenceTime } from "../src/logic/turnSpeed";
import type { SolveRecord } from "../src/types/solve";
import type { TrainerAttempt } from "../src/types/trainer";

const [file, count = "30"] = process.argv.slice(2);
if (!file) throw new Error("bun scripts/turn-speed.ts <backup.json> [sequences]");
const data = JSON.parse(readFileSync(file, "utf8"));
const solves: SolveRecord[] = data.nact_solves ?? [];
const attempts: TrainerAttempt[] = data.nact_trainer_attempts ?? [];

const line = (s: SequenceTime) =>
  `${s.sequence.join(" ").padEnd(10)} ${`${s.slower > 0 ? "+" : ""}${Math.round(s.slower * 100)} %`.padStart(7)}  ${String(s.measuredMs).padStart(4)} ms, expected ${String(s.expectedMs).padStart(4)}   ${s.samples} times in ${s.records} (${s.lastLayer} in the last layer)   z ${s.z.toFixed(1)}`;

const { slow, used, given } = turnSpeed(solves, attempts);
console.log(`${used} of ${given} solves and attempts could be used\n\nClearly slow:`);
for (const s of slow) console.log(`  ${line(s)}   about ${s.costPerSolveMs} ms a solve`);
if (!slow.length) console.log("  nothing");
const all = sequenceTimes(solves, attempts);
for (const n of [2, 3]) {
  console.log(`\nFurthest from the model, ${n} turns (many of them by chance: mind z):`);
  for (const s of all.filter((x) => x.sequence.length === n).slice(0, Number(count))) console.log(`  ${line(s)}`);
}
