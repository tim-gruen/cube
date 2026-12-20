/**
 * Stage trends and levers (insights/trends) over the cached facts of the
 * solves that count for baselines (hooks/useSolveInsights) — recomputed when
 * those change (a backfill step, a new solve). Pure arithmetic over at most
 * ~60 facts: well under a millisecond.
 *
 * `prime`: the caller is a page of its own (Stats): the history is primed
 * as on the Solve page (the facts not cached yet are backfilled in idle
 * time), and the backfill stops when the page closes.
 */

import { useEffect, useMemo } from "react";
import { type RankBy, type Trends, buildTrends } from "../logic/insights/trends";
import type { Level } from "../logic/insights/levels";
import { backfillPending, eligibleFacts, primeInsights, stopBackfill, useInsightsVersion } from "./useSolveInsights";
import { getSessions, getSolves } from "../services/solveStore";

export interface TrendsResult {
  trends: Trends | null;
  /** Facts still being worked out in the background. */
  pending: boolean;
}

/** `population`: whose trends (default: the newest CFOP solve's); null: none (nothing is computed). */
export function useTrends(options: { rankBy?: RankBy; level?: Level; prime?: boolean; population?: string | null } = {}): TrendsResult {
  const { rankBy = "own", level, prime = false, population } = options;
  useEffect(() => {
    if (!prime) return;
    primeInsights(getSolves(), getSessions());
    return () => {
      // the Solve page primes again when it opens
      stopBackfill();
    };
  }, [prime]);
  const v = useInsightsVersion();
  const trends = useMemo(
    () => (population === null ? null : buildTrends(eligibleFacts(), { rankBy, level, population })),
    // `v`: the facts changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [v, rankBy, level, population]
  );
  return { trends, pending: backfillPending() > 0 };
}
