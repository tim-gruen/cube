/**
 * The made-up solvers next to published numbers of real solves:
 * `bun scripts/coach-real.ts [solves]`. The numbers of the real solver are
 * summaries from a public report (docs/coach/07-simulated-learners.md says
 * which); no solve of theirs is in this repository. DEV ONLY.
 */
import "../src/testSetup";
import { computeFacts } from "../src/logic/insights/facts";
import { rowOf } from "../src/logic/coach/rows";
import { PARTS } from "../src/logic/coach/types";
import { mean, sd } from "../src/logic/coach/stats";
import { humanAt, humanHistory, person } from "../src/testing/human";
import { rng } from "../src/testing/madeSolve";
import { syntheticHistory } from "../src/testing/syntheticHistory";
import type { SolveRecord } from "../src/types/solve";

const n = Number(process.argv[2] ?? 600);
const q = (xs: readonly number[], p: number) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * p)];

function measure(solves: readonly SolveRecord[]): Record<string, number> {
  const ms = solves.map((s) => s.timeMs);
  const gaps = solves.flatMap((s) => s.moves.slice(1).map((m, i) => m.relativeMs - s.moves[i].relativeMs));
  const over = (x: number) => gaps.filter((g) => g > x).length / solves.length;
  const stage = (name: string) => solves.map((s) => {
    const at = s.cfop.findIndex((b) => b.stage === name);
    return s.cfop[at].timestampMs - (at ? s.cfop[at - 1].timestampMs : 0);
  });
  const rows = solves.map((s) => rowOf(computeFacts(s, undefined, null)!, s)!);
  // a turn and at once the same turn back
  const undone = solves.map((s) => s.moves.slice(1).filter((m, i) => m.move[0] === s.moves[i].move[0] && m.move !== s.moves[i].move && m.relativeMs - s.moves[i].relativeMs <= 1500).length);
  const med = q(ms, 0.5);
  const out: Record<string, number> = {
    "solve mean s": mean(ms) / 1000,
    "solve spread %": (100 * sd(ms)) / mean(ms),
    "solves over 1.25 x median %": (100 * ms.filter((x) => x > med * 1.25).length) / ms.length,
    "quarter turns a solve": mean(solves.map((s) => s.moves.length)),
    "gap p10 ms": q(gaps, 0.1),
    "gap p25": q(gaps, 0.25),
    "gap p50": q(gaps, 0.5),
    "gap p75": q(gaps, 0.75),
    "gap p90": q(gaps, 0.9),
    "gap p95": q(gaps, 0.95),
    "gap p99": q(gaps, 0.99),
    "gaps over 300 ms a solve": over(300),
    "over 500": over(500),
    "over 800": over(800),
    "over 1200": over(1200),
    "same turn back, a solve": mean(undone),
    "solves with one %": (100 * undone.filter(Boolean).length) / undone.length,
    "F2L moves": mean(rows.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0))),
    "F2L moves p10": q(rows.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0)), 0.1),
    "F2L moves p90": q(rows.map((r) => r.pairs.reduce((a, p) => a + p.moves, 0)), 0.9),
  };
  for (const s of ["cross", "f2l-1", "f2l-2", "f2l-3", "f2l-4", "oll", "pll"]) {
    const xs = stage(s);
    out[`${s} mean s`] = mean(xs) / 1000;
    out[`${s} sd s`] = sd(xs) / 1000;
  }
  for (const p of PARTS.slice(0, -1)) out[`part ${p} ms`] = mean(rows.map((r) => r.parts[p]));
  out["pair waits 1 / 2-4 ms"] = mean(rows.map((r) => r.pairs[0]?.look ?? 0));
  out["  2-4"] = mean(rows.flatMap((r) => r.pairs.slice(1).map((p) => p.look)));
  out["inside, all pairs"] = mean(rows.map((r) => r.pairs.reduce((a, p) => a + p.pause, 0)));
  return out;
}

/** Published summaries, 1,000 solves of one solver (the parts in our own units are not published). */
const REAL: Record<string, number> = {
  "solve mean s": 19.27, "solve spread %": 17.6, "quarter turns a solve": 82, "gap p10 ms": 61, "gap p25": 93, "gap p50": 150, "gap p75": 269, "gap p90": 538, "gap p95": 743, "gap p99": 1238,
  "gaps over 300 ms a solve": 17.2, "over 500": 9, "over 800": 3.3, "over 1200": 0.9, "same turn back, a solve": 2.03, "solves with one %": 85, "F2L moves": 37.6, "F2L moves p10": 30, "F2L moves p90": 45,
  "cross mean s": 2.83, "cross sd s": 2.48, "f2l-1 mean s": 2.88, "f2l-1 sd s": 1.36, "f2l-2 mean s": 2.8, "f2l-2 sd s": 1.24, "f2l-3 mean s": 2.59, "f2l-3 sd s": 1.07, "f2l-4 mean s": 2.19, "f2l-4 sd s": 0.95,
  "oll mean s": 2.63, "oll sd s": 0.95, "pll mean s": 3.33, "pll sd s": 1.5,
};
const plain = measure(syntheticHistory({ solves: n, seed: 4, fromMs: 19_270, toMs: 19_270 }).solves);
const human = measure(humanHistory({ skills: person(humanAt(19_270), rng(4), 0), solves: n, seed: 4 }));
const human15 = measure(humanHistory({ skills: person(humanAt(15_000), rng(4), 0), solves: n, seed: 4 }));
const f = (x: number | undefined) => (x === undefined ? "" : x >= 100 ? x.toFixed(0) : x.toFixed(2)).padStart(9);
console.log(`${"".padEnd(30)}${"real".padStart(9)}${"plain".padStart(9)}${"human".padStart(9)}${"human15".padStart(9)}`);
for (const k of Object.keys(human)) console.log(k.padEnd(30) + f(REAL[k]) + f(plain[k]) + f(human[k]) + f(human15[k]));
