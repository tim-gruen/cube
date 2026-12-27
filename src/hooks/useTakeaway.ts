/**
 * The takeaway of a solve in the app (logic/insights/takeaway), with what it
 * is measured against: the user's earlier solves and the level they work
 * towards. Everything comes from facts already in memory; nothing arrives
 * late, so the sentence does not change while it is being read (only the
 * background comparison of old solves can still move it: `pending`).
 */

import { useMemo } from "react";
import type { Level } from "../logic/insights/levels";
import { heldName } from "../logic/insights/held";
import { type CostId, type Takeaway, takeawayOf } from "../logic/insights/takeaway";
import { heldTokens } from "../logic/solveRotations";
import { goalLevelFor } from "../services/goalLevel";
import type { SolveRecord } from "../types/solve";
import { useGoalLevel } from "./useGoalLevel";
import { useMoveReading } from "./useMoveReading";
import { currentBoundaries, eligibleFacts, type SolveInsights, useHeldSolve, useInsightsVersion, useSolveInsights } from "./useSolveInsights";

export interface SolveTakeaway extends SolveInsights {
  takeaway: Takeaway | null;
  level: Level;
}

export function useTakeaway(recorded: SolveRecord | null, options: { about?: readonly CostId[]; readOnly?: boolean } = {}): SolveTakeaway {
  const { about, readOnly = false } = options;
  const record = useHeldSolve(recorded);
  const insights = useSolveInsights(record, { readOnly });
  const { facts, baselines } = insights;
  const reading = useMoveReading();
  const v = useInsightsVersion();
  const goal = useGoalLevel();
  const level = readOnly && facts ? goalLevelFor(facts.timeMs) : goal;
  const takeaway = useMemo(() => {
    if (!record || !facts) return null;
    const boundaries = currentBoundaries(record);
    const held = heldTokens(record, reading);
    const names = held ? new Map(held.flatMap((t) => (t.kind === "move" ? [[t.index, t.move] as const] : [])).reverse()) : null;
    return takeawayOf({ rec: record, facts, baselines, level, earlier: readOnly ? [] : eligibleFacts(), boundaries, nameOf: heldName(record, boundaries, names), about });
    // `v`: the earlier facts changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record, facts, baselines, level, reading, readOnly, about, v]);
  return { ...insights, takeaway, level };
}
