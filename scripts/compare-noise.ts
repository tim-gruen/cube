/**
 * How often does the coach say "better" or "worse" to somebody who has not
 * changed? It compares again every evening, so one comparison that is wrong in
 * 1 of 20 is wrong for 1 of 3 people within two weeks.
 * `bun scripts/compare-noise.ts`: 100 solves before, then 7 or 15 an evening,
 * compared with the coach's own arithmetic from the third evening and 15
 * solves on; for several limits, how many people hear a false one, and how
 * many of those who did get better hear that. The solvers are made up, their
 * spread checked against published numbers of real ones (docs/coach/07). How
 * much the form differs from day to day is a guess, so two are tried. DEV ONLY.
 */
import "../src/testSetup";
import { rowOf } from "../src/logic/coach/rows";
import { change, winsor } from "../src/logic/coach/stats";
import type { CoachRow } from "../src/logic/coach/types";
import { computeFacts } from "../src/logic/insights/facts";
import { humanAt, humanHistory, person } from "../src/testing/human";
import { rng } from "../src/testing/madeSolve";
import { OTHER, otherAt } from "../src/testing/otherHuman";

const [EVENINGS, FROM, LEAST, SIDE, TIMES] = [14, 3, 15, 100, 600];
const LIMITS = [0.05, 0.02, 0.01, 0.005, 0.002];
const PARTS: Record<string, (x: CoachRow) => number | null> = {
  "waits in F2L": (x) => x.parts.f2l_wait,
  cross: (x) => x.parts.cross,
  "first pair": (x) => (x.pairs[0]?.ok ? x.pairs[0].look : null),
  "OLL seen": (x) => (x.oll.ok ? x.oll.look : null),
  mistakes: (x) => x.parts.mistakes,
};
const r = rng(5);
const cells: { name: string; of: { ever: number; evenings: number; better7: number; better14: number; less14: number }[] }[] = [];
for (const [model, at, nature] of [["plain", humanAt, undefined], ["other", otherAt, OTHER]] as const) {
  const people = Array.from({ length: 8 }, (_, s) =>
    humanHistory({ skills: person(at(15_000), rng(s + 1), 0.15), nature, solves: 300, seed: s + 1 }).flatMap((x) => rowOf(computeFacts(x, undefined, null)!, x) ?? []));
  for (const [part, of] of Object.entries(PARTS))
    for (const per of [7, 15])
      for (const form of [0.02, 0.1]) {
        const out = LIMITS.map(() => ({ ever: 0, evenings: 0, better7: 0, better14: 0, less14: 0 }));
        for (const less of [0, 0.15, 0.3])
          for (let k = 0; k < TIMES; k++) {
            const pool = people[k % people.length].flatMap((x) => of(x) ?? []);
            const solves = (evenings: number, each: number, by: number) =>
              Array.from({ length: evenings }, () => 1 + r.normal() * form).flatMap((day) => Array.from({ length: each }, () => pool[Math.floor(r.next() * pool.length)] * day * by));
            const before = winsor(solves(10, SIDE / 10, 1));
            const after = solves(EVENINGS, per, 1 - less);
            const said = Array.from({ length: EVENINGS }, (_, e) => {
              const n = (e + 1) * per;
              return e + 1 < FROM || n < LEAST ? null : change(before, winsor(after.slice(Math.max(0, n - SIDE), n)));
            });
            LIMITS.forEach((limit, i) => {
              const o = out[i];
              const heard = said.map((c) => !!c && c.p < limit && (!less || c.diff < 0));
              const ever = heard.some(Boolean);
              if (!less) {
                o.evenings += heard.filter(Boolean).length / TIMES;
                if (ever) o.ever += 100 / TIMES;
              } else if (less === 0.3) {
                if (ever) o.better14 += 100 / TIMES;
                if (heard.slice(0, 7).some(Boolean)) o.better7 += 100 / TIMES;
              } else if (ever) o.less14 += 100 / TIMES;
            });
          }
        cells.push({ name: `${model}, ${part}`, of: out });
      }
}
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const show = (which: (name: string) => boolean) =>
  LIMITS.forEach((limit, i) => {
    const os = cells.filter((c) => which(c.name)).map((c) => c.of[i]);
    const f = (key: keyof (typeof os)[0]) => `${avg(os.map((o) => o[key])).toFixed(0)} (${Math.min(...os.map((o) => o[key])).toFixed(0)} to ${Math.max(...os.map((o) => o[key])).toFixed(0)})`;
    console.log(`  p < ${String(limit).padEnd(5)} false: ${f("ever")} of 100 people, ${avg(os.map((o) => o.evenings)).toFixed(1)} of ${EVENINGS} evenings | 30 % less, "better" by evening 7: ${f("better7")}, by 14: ${f("better14")} | 15 % less, by 14: ${f("less14")}`);
  });
console.log("All parts, average (lowest to highest)");
show(() => true);
for (const name of new Set(cells.map((c) => c.name))) {
  console.log(name);
  show((n) => n === name);
}
