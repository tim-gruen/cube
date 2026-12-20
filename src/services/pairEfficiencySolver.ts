/**
 * F2L pair efficiency through the app's solver worker (cubecoreSolver): the
 * replay and case recognition here (~1 ms), one optimal solve per pair in
 * the worker and one per other pair open at its start (the pair choice; up
 * to 10 in all — warm: under 1 ms each; the first time, the pair tables
 * build there in ~1 s — see prewarmPairSolvers). Results kept in memory per solve
 * and stored with the solve's cached facts (insightStore, `SolveFacts.pairs`),
 * so a reload does not work them out again.
 */

import type { SolveRecord } from "../types/solve";
import type { StageBoundary } from "../logic/stageDetection/types";
import type { SolveFacts } from "../logic/insights/types";
import { type PairEfficiency, finishPair, pairJobs, pairSolverStages } from "../logic/insights/pairEfficiency";
import { cubecoreSolver } from "./cubecoreSolver";
import { attachPairs } from "./insightStore";

/** Bump when the pair numbers change (pairEfficiency.ts): stored results under an older key are worked out again. */
const PAIRS_VERSION = 2;

const cache = new Map<string, Promise<PairEfficiency[]>>();

/** The cache key: the solve and the F2L units' raw ranges (a healed solve gets new ones). */
export function pairEfficiencyKey(rec: Pick<SolveRecord, "id">, facts: SolveFacts, boundaries: readonly StageBoundary[]): string {
  const ranges = facts.units
    .filter((u) => u.group === "f2l")
    .map((u) => `${u.startMove ?? "-"}:${u.endMove ?? "-"}`)
    .join(",");
  return `p${PAIRS_VERSION}|${rec.id}|${boundaries.find((b) => b.stage === "cross")?.detail ?? "-"}|${ranges}`;
}

/** Done already (no wait): the result in memory, else the one stored with `facts` under the same key, else undefined. */
const settled = new Map<string, PairEfficiency[]>();
export function cachedPairEfficiency(key: string, facts?: SolveFacts | null): PairEfficiency[] | undefined {
  const hit = settled.get(key);
  if (hit) return hit;
  if (facts?.pairs?.key !== key) return undefined;
  settled.set(key, facts.pairs.list);
  return facts.pairs.list;
}

/** Each F2L pair's efficiency, in unit order ([] for none / not CFOP). Rejects when the worker fails. */
export function loadPairEfficiency(rec: SolveRecord, facts: SolveFacts, boundaries: readonly StageBoundary[] = rec.cfop ?? []): Promise<PairEfficiency[]> {
  const key = pairEfficiencyKey(rec, facts, boundaries);
  let hit = cache.get(key);
  if (!hit) {
    hit = (async () => {
      const jobs = pairJobs(rec, facts, boundaries);
      if (!jobs.length) return [];
      const solver = cubecoreSolver();
      const solve = (stage: (typeof jobs)[number]["stage"], j: (typeof jobs)[number]) => solver.stageSolve(stage, j.state, { frame: j.frame }).then((r) => r?.[0]);
      // each pair and the other pairs open at its start (the pair choice): ≤ 10 solves, warm under 1 ms each
      const solutions = await Promise.all(jobs.map((j) => Promise.all([solve(j.stage, j), ...j.others.map((o) => solve(o.stage, j))])));
      return jobs.map((j, i) => finishPair(j, solutions[i][0], solutions[i].slice(1))).filter((p): p is PairEfficiency => p !== null);
    })();
    cache.set(key, hit);
    hit.then(
      (r) => {
        settled.set(key, r);
        attachPairs(rec.id, { key, list: r });
      },
      () => cache.delete(key) // useSolverFacts tries once more on the next open
    );
  }
  return hit;
}

let prewarmed: Promise<void> | null = null;
/**
 * Build the pair tables in the solver worker before they are needed (~1 s
 * of worker time the first time; Bun measured 0.9 s with the CPU busy, a
 * phone may take a few seconds). Call once after the app has loaded, at
 * idle time. Safe to call more than once.
 */
export function prewarmPairSolvers(): Promise<void> {
  // warmUp, not a distance: the tables come from IndexedDB after the first visit, and the worker
  // answers other requests (the next scramble, a cross length) between the tables it builds.
  prewarmed ??= cubecoreSolver()
    .warmUp(pairSolverStages())
    .then(() => undefined)
    .catch(() => {
      prewarmed = null;
    });
  return prewarmed;
}
