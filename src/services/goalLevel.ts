/**
 * The sub-X time the user works towards, for the timer: the goal line after
 * a solve, the marks of focus sets, the analysis. It is the coach's setting
 * (services/coachPlan: chosen there or in the timer's Options, sub-12 until
 * then); this only adds the average it depends on.
 */

import { CURRENT_WINDOW, MIN_AVERAGE } from "../logic/coach/goal";
import { trimmed } from "../logic/coach/stats";
import type { Level } from "../logic/insights/levels";
import { goalChoice, levelFor } from "./coachPlan";
import { recentFacts } from "./focusSet";

export function goalLevel(): Level {
  const times = recentFacts().slice(0, CURRENT_WINDOW);
  return levelFor(goalChoice(), times.length >= MIN_AVERAGE ? trimmed(times, (f) => f.timeMs).average : null);
}
/** For a solve without a history of its own (a shared one). */
export const goalLevelFor = (timeMs: number): Level => levelFor(goalChoice(), timeMs);
