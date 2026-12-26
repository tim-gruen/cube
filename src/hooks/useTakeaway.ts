/**
 * The takeaway of a solve in the app (logic/insights/takeaway), with what it
 * is measured against: the user's earlier solves and the level they work
 * towards. Everything comes from facts already in memory; nothing arrives
 * late, so the sentence does not change while it is being read (only the
 * background comparison of old solves can still move it: `pending`).
 */

import { useMemo, useSyncExternalStore } from "react";
import type { Level } from "../logic/insights/levels";
import { MIN_SAMPLES } from "../logic/insights/types";
import { heldName } from "../logic/insights/held";
import { type CostId, type Takeaway, takeawayOf } from "../logic/insights/takeaway";
import { heldTokens } from "../logic/solveRotations";
import { goalLevel, type LevelChoice, onLevelChoice, readLevelChoice } from "../services/goalLevel";
import type { SolveRecord } from "../types/solve";
import { useMoveReading } from "./useMoveReading";
import { currentBoundaries, eligibleFacts, type SolveInsights, useInsightsVersion, useSolveInsights } from "./useSolveInsights";

/** Re-renders when the user picks another goal. */
export const useLevelChoice = (): LevelChoice => useSyncExternalStore(onLevelChoice, readLevelChoice, readLevelChoice);

export interface SolveTakeaway extends SolveInsights {
  takeaway: Takeaway | null;
  level: Level;
}

export function useTakeaway(record: SolveRecord | null, options: { about?: readonly CostId[]; readOnly?: boolean } = {}): SolveTakeaway {
  const { about, readOnly = false } = options;
  const insights = useSolveInsights(record, { readOnly });
  const { facts, baselines } = insights;
  const reading = useMoveReading();
  const choice = useLevelChoice();
  const v = useInsightsVersion();
  const level = useMemo(
    () => goalLevel(readOnly && facts ? facts.timeMs : baselines && baselines.n >= MIN_SAMPLES ? baselines.total.median : (facts?.timeMs ?? null)),
    // `choice` is read inside goalLevel
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baselines, facts, readOnly, choice]
  );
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
