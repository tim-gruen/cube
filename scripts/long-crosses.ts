/**
 * Does the coach say "your long crosses cost you" to somebody for whom that is
 * not so, and does it say it when it is (logic/coach/findings longCrosses)?
 * Made-up solvers whose crosses are drawn from all crosses, as often as each
 * length comes, with `lost` turns too many on the long ones and `short` on the
 * others, whatever else a cross has: slips, stops, uneven speed.
 *
 *   bun scripts/long-crosses.ts [solvers]
 *
 * DEV ONLY. The numbers are in docs/coach/07-simulated-learners.md.
 */
import "../src/testSetup";
import { crossKey } from "../src/logic/crossCoach/crossModel";
import { crossTable } from "../src/logic/crossTraining/shortScramble";
import { candidates, findingsOf } from "../src/logic/coach/findings";
import type { CoachRow } from "../src/logic/coach/types";
import { rng } from "../src/testing/madeSolve";

const people = Number(process.argv[2] ?? 500);
const all = crossTable().byLength.flat();
const { distance } = crossTable();
const LOOKS = [50, 100, 200];

/** Turns too many: 0, 1, 2 … around `mean`. */
const extra = (r: ReturnType<typeof rng>, mean: number) => {
  let n = 0;
  for (let left = r.next(), p = Math.exp(-mean), sum = p; left > sum && n < 8; ) sum += p *= mean / ++n;
  return n;
};
function solver(seed: number, short: number, long: number): CoachRow[] {
  const r = rng(seed);
  const perTurn = 170 + 40 * r.next();
  return Array.from({ length: LOOKS.at(-1)! }, (_, k) => {
    const at = all[Math.floor(r.next() * all.length)];
    const least = distance[crossKey(at)];
    const moves = least + extra(r, least >= 6 ? long : short);
    // one longer stop now and then, and a mistake in one cross of eight
    const pause = r.next() < 0.4 ? 200 + 600 * r.next() : 60;
    const wrong = r.next() < 0.12 ? 300 + 900 * r.next() : 0;
    const turning = moves * perTurn * (1 + 0.15 * r.normal());
    return { id: `${k}`, at: -k, ms: 15_000, pop: "CFOP|0|cube", face: "U", parts: { cross: turning + pause, f2l_wait: 0, f2l_turn: 0, oll_recog: 0, oll_exec: 0, pll_recog: 0, pll_exec: 0, auf: 0, mistakes: wrong, stop: 0 }, cross: { moves, pause, ok: !wrong, from: crossKey(at) }, pairs: [], oll: { case: null, look: 0, exec: 0, ok: false }, pll: { case: null, look: 0, exec: 0, ok: false }, wrong: { undo: 0, pair: 0, alg: 0, auf: 0 }, wrongIn: { cross: wrong, f2l: 0, oll: 0, pll: 0 }, slips: [], lastAuf: 0, rotation: null, planMs: null } as CoachRow;
  });
}
console.log(`Percent of ${people} made-up solvers told that their long crosses cost them, after ${LOOKS.join(", ")} solves\n`);
console.log(`| turns too many, short / long | ${LOOKS.join(" | ")} |\n|---|${LOOKS.map(() => "---|").join("")}`);
for (const [short, long] of [[0.5, 0.5], [1.5, 1.5], [0.5, 0.8], [0.5, 1], [0.5, 1.5], [0.5, 2]]) {
  const told = LOOKS.map((n) => Array.from({ length: people }, (_, i) => findingsOf(solver(i + 1, short, long).slice(0, n), 12).some((f) => f.id === "cross-long")).filter(Boolean).length);
  console.log(`| ${short} / ${long} | ${told.map((x) => `${((100 * x) / people).toFixed(1)} %`).join(" | ")} |`);
}
console.log(`\nQuestions asked at once: ${candidates(solver(1, 1, 1), 12).filter((c) => !c.set).length} about habits.`);
