/**
 * The trainer page has two entries: "Cross" in the header, used every day, and
 * "Steps" under More: the rest, one step at a time. The page itself opens on the step last practised, so the
 * entry sets that step first, unless it already is one of its own.
 */

import type { TrainerType } from "../types/trainer";

export type TrainerEntry = "cross" | "steps";

const KEY = "nact_trainers";
/** The cross and its two ideas, then the way from it into the first two pairs, one step harder each, in the order the page lists them. The catalogue's "cross" family has two more, listed with the F2L (trainerEntry.test compares). */
export const CROSS_TYPES: readonly TrainerType[] = ["cross", "cross-along", "cross-bottom", "cross-corner", "cross-edge", "cross-pair", "cross-pairs", "xcross"];

export const entryOf = (type: TrainerType): TrainerEntry => (CROSS_TYPES.includes(type) ? "cross" : "steps");

/** What a family was left at once `type` is chosen. The steps not on the Cross page do not change where that is left. */
export const leftAt = <F extends string>(last: Record<F, TrainerType>, def: { id: TrainerType; family: F }): Record<F, TrainerType> =>
  def.family === "cross" && !CROSS_TYPES.includes(def.id) ? last : { ...last, [def.family]: def.id };

/** The other step practised last, while Cross is open: also after the page was loaded again. */
const STEP_KEY = "nact_trainers_step";
const lastStep = (): TrainerType | null => {
  const step = localStorage.getItem(STEP_KEY) as TrainerType | null;
  return step && entryOf(step) === "steps" ? step : null;
};

export function setTrainerEntry(entry: TrainerEntry): void {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as { type?: TrainerType; lastByFamily?: Record<string, TrainerType> } | null;
    const type = kept?.type ?? "cross";
    if (entryOf(type) === entry) return;
    if (entry === "cross") localStorage.setItem(STEP_KEY, type);
    // kept from before some moved to the other entry
    const cross = kept?.lastByFamily?.cross ?? "cross";
    const next = entry === "cross" ? (entryOf(cross) === "cross" ? cross : "cross") : (lastStep() ?? kept?.lastByFamily?.f2l ?? "f2l");
    localStorage.setItem(KEY, JSON.stringify({ ...kept, type: next }));
  } catch {
    // The page then opens where it was left.
  }
}
