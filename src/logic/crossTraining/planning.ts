/**
 * The planning phase: the case is there, the clock runs, the first turn ends it.
 *
 * Without a limit (how everyone starts: planning well comes before planning
 * fast) the time that has passed is shown. With one, what is left; after it the
 * clock goes on, so it is plain by how much.
 */

import type { TrainerType } from "../../types/trainer";

export type TrainMode = "plan" | "free";

/** 0 = no limit. */
export const PLAN_SECONDS = [0, 30, 20, 15, 10, 8, 5] as const;
export const DEFAULT_PLAN_SECONDS = 0;

/** Plan mode is for steps planned in inspection. */
export const PLANNED: readonly TrainerType[] = ["cross", "cross-along", "cross-bottom", "cross-corner", "cross-edge", "cross-pair", "cross-pairs", "xcross", "xxcross"];
export const canPlan = (type: TrainerType): boolean => PLANNED.includes(type);

export interface PlanClock {
  /** Whole seconds to show: what is left, or what has passed (over the limit, or without one). */
  seconds: number;
  state: "left" | "over" | "open";
  /** Last three seconds. */
  hurry: boolean;
}

export function planClock(elapsedMs: number, limitSeconds: number): PlanClock {
  const elapsed = Math.max(0, elapsedMs) / 1000;
  if (!limitSeconds) return { seconds: Math.floor(elapsed), state: "open", hurry: false };
  const left = limitSeconds - elapsed;
  if (left > 0) return { seconds: Math.ceil(left), state: "left", hurry: left <= 3 };
  return { seconds: Math.floor(-left), state: "over", hurry: true };
}
