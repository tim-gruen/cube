/**
 * Facts about a solve that need a solver (Tier 2 of the analysis), all in
 * the app's solver worker, kept in memory per solve (the pairs also with the stored facts):
 * - the cross's optimal length — the cross trainer's solver on the face the
 *   cross was built on (frameForBottom), exactly as the analysis always
 *   computed it;
 * - each F2L pair's move efficiency (user feedback 5): its optimal from
 *   where it started and its case's standard algorithm
 *   (logic/insights/pairEfficiency.ts, services/pairEfficiencySolver.ts),
 *   stored with the cached facts once worked out — with the other pairs open
 *   at each pair's start, for the pair choice (logic/insights/pairChoice.ts).
 *   A failure is tried once more the next time the solve is shown.
 *   It arrives after the cross (same worker, in order): `pairEfficiency` is
 *   null while loading, [] for none.
 *
 * Rule for every consumer: solver facts only add a detail line or a table
 * cell — the pair items are appended after the verdict, never ranked into it.
 */

import { useEffect, useMemo, useState } from "react";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import type { SolveRecord } from "../types/solve";
import type { StageBoundary } from "../logic/stageDetection/types";
import { crossCaseOf } from "../logic/solveCases";
import { frameForBottom } from "../logic/trainerCatalog";
import { SOLVER_FACTS_VERSION, type SolveFacts, type SolverFacts } from "../logic/insights/types";
import type { PairEfficiency } from "../logic/insights/pairEfficiency";
import { computeFacts } from "../logic/insights/facts";
import { cubecoreSolver } from "../services/cubecoreSolver";
import { cachedPairEfficiency, loadPairEfficiency, pairEfficiencyKey } from "../services/pairEfficiencySolver";

export interface SolverFactsResult extends SolverFacts {
  /** Per F2L pair, in unit order; null while loading ([] for none / not CFOP). */
  pairEfficiency: PairEfficiency[] | null;
  /** Set when the pair efficiency failed (pairEfficiency is then [], so nothing keeps showing "loading"). */
  pairEfficiencyError?: string;
}

const cache = new Map<string, SolverFacts>();
const pairErrors = new Map<string, string>();
/** Pair keys already tried again after a failure: one retry, on the next open. */
const pairRetried = new Set<string>();

/**
 * Null while the cross is pending. `facts`: the solve's facts if the caller
 * has them (null = not yet); left out, they are computed here after paint.
 */
export function useSolverFacts(record: SolveRecord, boundaries: readonly StageBoundary[], facts?: SolveFacts | null): SolverFactsResult | null {
  const crossCase = useMemo(() => (record.method === "CFOP" ? crossCaseOf(record, boundaries) : null), [record, boundaries]);
  const key = `${record.id}|${crossCase?.face ?? "-"}`;
  const [, setDone] = useState(0);
  useEffect(() => {
    if (cache.has(key)) return;
    if (!crossCase) {
      cache.set(key, { v: SOLVER_FACTS_VERSION });
      setDone((n) => n + 1);
      return;
    }
    let cancelled = false;
    const settle = (f: SolverFacts) => {
      cache.set(key, f);
      if (!cancelled) setDone((n) => n + 1);
    };
    cubecoreSolver()
      .stageDistance(CFOP_TRAINERS.cross(), crossCase.start, { frame: frameForBottom(crossCase.face) })
      .then((d) => settle(typeof d === "number" ? { v: SOLVER_FACTS_VERSION, cross: { optimal: d } } : { v: SOLVER_FACTS_VERSION }))
      // a failed worker: no cross length, but settled — else the whole result (pairs included) stayed null for good
      .catch(() => settle({ v: SOLVER_FACTS_VERSION }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // F2L pair efficiency: the caller's facts, or our own computed after paint.
  const [ownFacts, setOwnFacts] = useState<{ record: SolveRecord; boundaries: readonly StageBoundary[]; facts: SolveFacts | null } | null>(null);
  useEffect(() => {
    if (facts !== undefined || record.method !== "CFOP") return;
    if (ownFacts && ownFacts.record === record && ownFacts.boundaries === boundaries) return;
    let f: SolveFacts | null = null;
    try {
      f = computeFacts(record, boundaries);
    } catch {
      f = null;
    }
    setOwnFacts({ record, boundaries, facts: f });
  }, [facts, record, boundaries, ownFacts]);
  const pairFacts = facts !== undefined ? facts : ownFacts && ownFacts.record === record && ownFacts.boundaries === boundaries ? ownFacts.facts : null;
  const noPairs = record.method !== "CFOP" || (facts === undefined && ownFacts?.record === record && ownFacts.boundaries === boundaries && !ownFacts.facts);
  const pairKey = pairFacts && !noPairs ? pairEfficiencyKey(record, pairFacts, boundaries) : null;
  useEffect(() => {
    if (!pairKey || !pairFacts || cachedPairEfficiency(pairKey, pairFacts)) return;
    if (pairErrors.has(pairKey)) {
      // failed before (an earlier open): try once more, then leave it
      if (pairRetried.has(pairKey)) return;
      pairRetried.add(pairKey);
      pairErrors.delete(pairKey);
    }
    let cancelled = false;
    loadPairEfficiency(record, pairFacts, boundaries).then(
      () => {
        if (!cancelled) setDone((n) => n + 1);
      },
      (e: unknown) => {
        pairErrors.set(pairKey, e instanceof Error ? e.message : String(e));
        if (!cancelled) setDone((n) => n + 1);
      }
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairKey]);

  const cross = cache.get(key) ?? null;
  const error = pairKey ? pairErrors.get(pairKey) : undefined;
  const pairs = noPairs || error ? EMPTY : pairKey ? (cachedPairEfficiency(pairKey, pairFacts) ?? null) : null;
  return useMemo(
    () => (cross ? { ...cross, pairEfficiency: pairs, ...(error ? { pairEfficiencyError: error } : {}) } : null),
    [cross, pairs, error]
  );
}

const EMPTY: PairEfficiency[] = [];
