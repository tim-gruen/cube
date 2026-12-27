/**
 * The way to cross + first pair, as steps to climb: one corner, a corner and
 * its edge, the first pair, two pairs. Each has its own lengths ("Adapts to
 * you", progression.ts) and the same rule leads from one to the next:
 *
 * - 7 of the last 10 on a step's last length: the next step.
 * - 6 misses on its first length: back one.
 *
 * The last step of "Cross + first pair" is mixed crosses with 15 s to plan, as
 * in a solve.
 *
 * Only while the length adapts and the user has not switched it off
 * (`climbs`). A step picked by hand is where the climbing goes on from, and
 * what was reached on the others is kept (`autoSteps`).
 *
 * The numbers are rules of thumb, like the lengths.
 */

import type { TrainerType } from "../../types/trainer";
import { trainerById } from "../trainerCatalog";
import type { AutoStep, Step } from "./progression";

export const CLIMB: readonly TrainerType[] = ["cross-corner", "cross-edge", "cross-pair", "cross-pairs"];

/** The step to go to after this `change` (progression stepChange); null: it stays. */
export function climbTo(type: TrainerType, steps: readonly Step[], index: number, change: 1 | 0 | -1): TrainerType | null {
  const at = CLIMB.indexOf(type);
  if (at < 0) return null;
  if (change === 1 && index === steps.length - 1) return CLIMB[at + 1] ?? null;
  if (change === -1 && index === 0) return CLIMB[at - 1] ?? null;
  return null;
}

/** Its name in a sentence: "cross + corner and edge". */
export function exerciseBeside(type: TrainerType, steps: readonly Step[], index: number, change: 1 | -1): string | null {
  const to = climbTo(type, steps, index, change);
  return to && trainerById(to)!.label.toLowerCase();
}

/** Arriving there: where it was left, counted afresh. */
export const arrive = (kept: AutoStep, now: number): AutoStep => ({ ...kept, since: now });
