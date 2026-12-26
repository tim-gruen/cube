/** The goal of the coach page and the timer, for components (services/goalLevel). */

import { useMemo, useSyncExternalStore } from "react";
import type { GoalChoice } from "../logic/coach/goal";
import type { Level } from "../logic/insights/levels";
import { goalChoice, onCoachPlanChange } from "../services/coachPlan";
import { goalLevel } from "../services/goalLevel";
import { useInsightsVersion } from "./useSolveInsights";

/** As chosen; null: not chosen yet. */
export const useGoalChoice = (): GoalChoice | null => useSyncExternalStore(onCoachPlanChange, goalChoice, goalChoice);

export function useGoalLevel(): Level {
  const choice = useGoalChoice();
  const v = useInsightsVersion();
  // both are read from their stores
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(goalLevel, [choice, v]);
}
