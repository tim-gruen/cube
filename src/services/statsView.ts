/**
 * The Stats page's view — "What to train" (stage trends, the biggest
 * levers) or "Cases" — remembered across visits; the Session focus card
 * opens the Stats tab on "What to train" (`openWhatToTrain`).
 */

import { openTab } from "./tabNav";

export const STATS_VIEW_KEY = "nact_stats_view";
export type StatsView = "train" | "cases";

export function readStatsView(): StatsView {
  try {
    return localStorage.getItem(STATS_VIEW_KEY) === "cases" ? "cases" : "train";
  } catch {
    return "train";
  }
}

export function writeStatsView(v: StatsView): void {
  try {
    localStorage.setItem(STATS_VIEW_KEY, v);
  } catch {
    // storage unavailable — the view just isn't remembered
  }
}

/** Switch to Stats → What to train. */
export function openWhatToTrain(): void {
  writeStatsView("train");
  openTab("stats");
}
