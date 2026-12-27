/**
 * How sure is "it went from 2.6 to 2.1 s" with so few solves on three
 * evenings? `bun scripts/compare-noise.ts`: 100 solves before, n after, the
 * coach's own comparison (coach/review); how often it speaks when nothing
 * changed, and when the wait before the pairs or the whole average really fell
 * by so much. The solvers are made up, their spread checked against published
 * numbers of real ones (docs/coach/07). How much the form differs from day to
 * day is a guess, so three are tried. DEV ONLY.
 */
import "../src/testSetup";
import { rowOf } from "../src/logic/coach/rows";
import { change, mean, sd, winsor } from "../src/logic/coach/stats";
import { computeFacts } from "../src/logic/insights/facts";
import { humanAt, humanHistory, person } from "../src/testing/human";
import { rng } from "../src/testing/madeSolve";
import { OTHER, otherAt } from "../src/testing/otherHuman";

const ASKED = [9, 18, 21, 30, 45, 60];
const TIMES = 4000;
const DAYS = 3;
const r = rng(5);
for (const [name, at, nature] of [["plain", humanAt, undefined], ["other", otherAt, OTHER]] as const) {
  const people = Array.from({ length: 8 }, (_, seed) =>
    humanHistory({ skills: person(at(15_000), rng(seed + 1), 0.15), nature, solves: 200, seed: seed + 1 }).flatMap((s) => rowOf(computeFacts(s, undefined, null)!, s) ?? []));
  for (const [what, of] of [["waits in F2L", (x: (typeof people)[0][0]) => x.parts.f2l_wait], ["whole solve", (x: (typeof people)[0][0]) => x.ms]] as const) {
    const pools = people.map((rows) => rows.map(of));
    console.log(`\n${name}, ${what}: ${(mean(pools.map(mean)) / 1000).toFixed(2)} s, spread ${(mean(pools.map(sd)) / 1000).toFixed(2)} s`);
    for (const form of [0.02, 0.05, 0.1])
      for (const less of [0, 0.15, 0.3]) {
        const said = ASKED.map((n) => {
          let [better, worse] = [0, 0];
          for (let k = 0; k < TIMES; k++) {
            const pool = pools[k % pools.length];
            const draw = (m: number, days: number, by: number) => {
              const day = Array.from({ length: days }, () => 1 + r.normal() * form);
              return Array.from({ length: m }, (_, i) => pool[Math.floor(r.next() * pool.length)] * day[i % days] * by);
            };
            const c = change(winsor(draw(100, 10, 1)), winsor(draw(n, DAYS, 1 - less)))!;
            if (c.hi < 0) better++;
            else if (c.lo > 0) worse++;
          }
          return `${String(Math.round((100 * better) / TIMES)).padStart(3)}/${Math.round((100 * worse) / TIMES)}`;
        });
        console.log(`form ±${form * 100} %, ${less * 100} % less: ${ASKED.map((n, i) => `${n}: ${said[i]}`).join("   ")}`);
      }
  }
}
