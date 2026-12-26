/**
 * The planning phase: the case is there, the clock runs, the first turn ends it.
 *
 * Running out of time does not fail the attempt (the pass mark is about the
 * plan, not the clock), but the clock keeps counting so it is plain by how
 * much. "No clock" still shows the time that has passed.
 */

import type { TrainerType } from "../../types/trainer";

export type TrainMode = "plan" | "free";

/** 0 = no limit. */
export const PLAN_SECONDS = [15, 8, 5, 0] as const;
export const DEFAULT_PLAN_SECONDS = 15;

/** Plan mode is for steps planned in inspection. */
export const PLANNED: readonly TrainerType[] = ["cross", "xcross", "xxcross"];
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

/** "Planned for 9.4 s", and by how much it went over. */
export function planText(planMs: number, limitSeconds: number): string {
  const s = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const over = planMs - limitSeconds * 1000;
  return limitSeconds && over >= 100 ? `Planned for ${s(planMs)}, ${s(over)} over the clock` : `Planned for ${s(planMs)}`;
}
