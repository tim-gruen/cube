/**
 * Is what matters now in the window, without scrolling? Every page in every
 * phase, in the sizes of the laptops it is used on and on a phone:
 *
 *   bun scripts/fits.ts [--only=solve-start,coach] [--sizes=1440x700] [--site=<build>] [--shots=<dir> [--all=1]] [--json=<file>]
 *
 * It fails when something is out. A page marks what matters with
 * `data-now="name"`; which of them a phase needs is said here (scripts/fits/*).
 * A new page or phase: mark it, and add a line there. The rule is in
 * docs/coach/15-around-the-exercise.md, "In one window".
 */
import { writeFileSync } from "node:fs";
import { crossPhases } from "./fits/cross";
import { done, p, rows } from "./fits/drive";
import { exercisePhases } from "./fits/exercises";
import { pagePhases } from "./fits/pages";
import { solvePhases } from "./fits/solve";
import { switchPhases } from "./fits/switch";

const all: Record<string, () => Promise<void>> = { ...solvePhases, ...crossPhases, ...exercisePhases, ...pagePhases, ...switchPhases };
const value = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const only = value("only")?.split(",");
let failed = 0;
for (const [name, play] of Object.entries(all)) {
  if (only && !only.includes(name)) continue;
  try {
    await play();
  } catch (e) {
    failed++;
    console.log(`FAILED ${name}: ${String(e).slice(0, 400)}`);
    if (value("shots")) await p.shot(`${value("shots")}/failed-${name}.png`);
  }
}
const json = value("json");
if (json) writeFileSync(json, JSON.stringify(rows, null, 1));
const out = rows.filter((r) => r.out.length).length;
console.log(`\n${rows.length - out} of ${rows.length} fit (${new Set(rows.map((r) => r.phase)).size} phases, ${new Set(rows.map((r) => r.size)).size} sizes)${failed ? `, ${failed} could not be played` : ""}`);
const said = [...new Set(p.problems)];
if (said.length) console.log(said.map((x) => x.slice(0, 300)).join("\n"));
done();
process.exit(out || failed ? 1 : 0);
