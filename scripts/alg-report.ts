/**
 * Which algorithms cost the user most, from the pulled folder or a backup file
 * (scripts/practiceInput.ts): turned slowly for how easy they are, seen late,
 * or going wrong. The logic is src/logic/algReport; a page can show the same.
 * DEV ONLY. Reads only, prints only: real solves never go into the repo.
 *
 *   bun scripts/alg-report.ts [folder or backup.json] [--slots] [--level=12] [--rows=40]
 *
 * --slots: F2L cases slot by slot, as the cube was held.
 */
import "../src/testSetup";
import "fake-indexeddb/auto";
import { currentBoundaries } from "../src/hooks/useSolveInsights";
import { executionsOf } from "../src/logic/algReport/read";
import { reportOf } from "../src/logic/algReport/report";
import type { AlgReportRow } from "../src/logic/algReport/types";
import type { Level } from "../src/logic/insights/levels";
import { coachSolves } from "../src/services/coachData";
import { storageReady } from "../src/services/db";
import { importBackup } from "../src/services/dbBackup";
import { heldSolve, loadSolveTracks } from "../src/services/solveTracks";
import { DATA_DIR, readInput } from "./practiceInput";

const args = process.argv.slice(2);
const option = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const count = Number(option("rows") ?? 40);

await storageReady();
await importBackup(JSON.stringify(readInput(args.find((a) => !a.startsWith("--")) ?? DATA_DIR).backup));
await loadSolveTracks();
const solves = coachSolves();
const executions = solves.flatMap((s) => executionsOf(heldSolve(s), currentBoundaries(s)));
const rows = reportOf(executions, { slots: args.includes("--slots"), level: Number(option("level") ?? 12) as Level });

const percent = (x: number) => `${x > 0 ? "+" : ""}${Math.round(x * 100)} %`;
function print(r: AlgReportRow): void {
  const { loss, pace } = r;
  console.log(`${r.name}${r.slot ? ` ${r.slot}` : ""}: ${r.lossPerSolveMs} ms a solve (turning ${loss.turning}, seeing ${loss.seeing}, faults ${loss.faults}), ${r.confidence}; seen ${r.n}×`);
  console.log(`    ${r.alg || "(never turned to its end)"}${r.listed || !r.alg ? "" : "   (not in the list)"}`);
  if (pace) console.log(`    ${pace.medianMs} ms (${pace.spreadMs.join("–")}, ${pace.tps} turns/s, ${r.timed}×), fair ${pace.fairMs}, for the goal ${pace.goalMs}: ${percent(pace.over)} [${pace.overRange.map(percent).join(", ")}] ${pace.confidence}`);
  if (r.seeConfidence !== "unsure") console.log(`    seen late: ${r.seeMs} ms, ${r.seeOverMs} more than usual, ${r.seeConfidence}`);
  const kinds = Object.entries(r.failureKinds).map(([k, n]) => `${k} ${n}`).join(", ");
  if (kinds) console.log(`    went wrong ${r.failures} of ${r.n} (${r.failureConfidence}): ${kinds}${r.slipAt ? `; at ${r.slipAt.move}, turn ${r.slipAt.token + 1}, ${r.slipAt.times}×` : ""}`);
  if (r.stop) console.log(`    stands still at ${r.stop.move} in "${r.stop.around}": ${r.stop.ms} ms, usual ${r.stop.usualMs}, ${r.stop.times} of ${r.stop.of}`);
}

console.log(`${solves.length} solves, ${executions.length} executions`);
for (const kind of ["pll", "oll", "f2l"] as const) {
  const own = rows.filter((r) => r.kind === kind);
  const sum = (part: keyof AlgReportRow["loss"]) => own.reduce((a, r) => a + r.loss[part], 0);
  console.log(`\n── ${kind.toUpperCase()}: ${sum("turning") + sum("seeing") + sum("faults")} ms a solve: turning ${sum("turning")}, seeing ${sum("seeing")}, faults ${sum("faults")} ──`);
  own.slice(0, count).forEach(print);
}
process.exit(0);
