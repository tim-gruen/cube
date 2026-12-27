/**
 * The trainer page has two entries: "Cross" in the header, used every day, and
 * "Other steps". The page itself opens on the step last practised, so the
 * entry sets that step first, unless it already is one of its own.
 */

import type { TrainerType } from "../types/trainer";

export type TrainerEntry = "cross" | "steps";

const KEY = "nact_trainers";
/** The "cross" family of logic/trainerCatalog, which is too big for the app's shell (trainerEntry.test compares). */
export const CROSS_TYPES: readonly TrainerType[] = ["cross", "cross-corner", "cross-edge", "cross-pair", "cross-pairs", "xcross", "xxcross", "pair"];

export const entryOf = (type: TrainerType): TrainerEntry => (CROSS_TYPES.includes(type) ? "cross" : "steps");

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
    const next = entry === "cross" ? (kept?.lastByFamily?.cross ?? "cross") : (lastStep() ?? kept?.lastByFamily?.f2l ?? "f2l");
    localStorage.setItem(KEY, JSON.stringify({ ...kept, type: next }));
  } catch {
    // The page then opens where it was left.
  }
}
