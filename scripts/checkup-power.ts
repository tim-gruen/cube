/**
 * How often a check-up names the right limit, by solver and by how many
 * repetitions: the tables of docs/coach/08-check-up.md. `bun scripts/checkup-power.ts [runs]`
 */
import "../src/testSetup";
import { measure } from "../src/logic/checkup/measure";
import { limitOf } from "../src/logic/checkup/verdict";
import { type Solver, madeUpCheckup } from "../src/testing/checkupSolver";

const RUNS = Number(process.argv[2] ?? 1000);
const solver = (hands: number, plan: number, pairs: number, last: number, more: Partial<Solver> = {}): Solver => ({ over: { hands, plan, pairs, last }, ...more });
const SOLVERS: Record<string, Solver> = {
  "hands 3.0": solver(3000, 150, 300, 150),
  "hands 2.0": solver(2000, 150, 300, 150),
  "pairs 2.5": solver(300, 150, 2500, 150),
  "pairs 1.5": solver(300, 150, 1500, 150),
  "plan 2.0": solver(300, 2000, 300, 150),
  "plan 1.3": solver(300, 1300, 300, 150),
  "last 2.0": solver(300, 150, 300, 2000),
  "last 1.3": solver(300, 150, 300, 1300),
  "pairs 2.5, slow to learn": solver(300, 150, 2500, 150, { forgets: 0.6 }),
  "plan 2.0, loses it": solver(300, 2000, 300, 150, { loses: 0.6 }),
  "even": solver(1500, 500, 500, 500),
};
function table(o: Parameters<typeof madeUpCheckup>[2]) {
  for (const [name, s] of Object.entries(SOLVERS)) {
    const n: Record<string, number> = {};
    const f: number[] = [];
    let se = 0;
    for (let i = 0; i < RUNS; i++) {
      const { run, rows } = madeUpCheckup(s, i + 1, o);
      const m = measure(run.trials, rows, 12);
      const l = String(limitOf(m));
      n[l] = (n[l] ?? 0) + 1;
      f.push(m.skills.hands.ms - m.skills.hands.goalMs - s.over.hands);
      se += m.skills.hands.se / RUNS;
    }
    const bias = f.reduce((a, b) => a + b) / RUNS;
    const err = Math.sqrt(f.reduce((a, x) => a + (x - bias) ** 2, 0) / RUNS);
    console.log(name.padEnd(26), Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((100 * v) / RUNS).toFixed(1)}%`).join("  ").padEnd(60), `hands off by ${bias.toFixed(0)} ± ${err.toFixed(0)}, said ± ${se.toFixed(0)}`);
  }
}
for (const o of [{}, { reps: 4 }, { reps: 5 }, { reps: 8 }, { sets: 2 }, { sets: 4 }, { crosses: 4 }, { solves: 25 }]) {
  console.log("\n", JSON.stringify(o));
  table(o);
}
