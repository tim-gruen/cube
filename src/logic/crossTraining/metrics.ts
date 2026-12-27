/**
 * The two or three numbers under the exercise that should go down. Where an
 * attempt is passed or not ("Plan first"), only what is judged there: a line
 * that goes up beside "slow is fine" would ask for something the exercise does
 * not. So nothing while a piece is followed, no turning time where only stops
 * count, and the planning time only against a limit.
 *
 * Pure.
 */

import type { TrainerAttempt } from "../../types/trainer";
import { type Trend, trend } from "./trends";

export interface Metric {
  name: string;
  trend: Trend;
  format: (v: number) => string;
}

/** A longer look than this was a phone call, not planning. */
const AWAY_MS = 60_000;

const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 9950 ? 2 : 1)} s`;
const moves = (n: number) => n.toFixed(1);

/** `list`: attempts of one exercise that were finished, oldest first. */
export function metricsOf(list: readonly TrainerAttempt[], plan: boolean): Metric[] {
  if (plan && list.some((a) => a.follow)) return [];
  const measured = list.filter((a) => a.optimalLength > 0);
  const judged = plan && measured.length > 0;
  const look: Metric = { name: plan ? "Planning" : "Looking", trend: trend(list.map((a) => a.planMs ?? a.recognitionMs).filter((ms) => (ms ?? 0) <= AWAY_MS)), format: seconds };
  const turning: Metric = { name: "Turning", trend: trend(list.map((a) => a.execMs ?? a.timeMs)), format: seconds };
  const stop: Metric = { name: judged && list.some((a) => a.firstPair) ? "Longest stop in the cross" : "Longest stop", trend: trend(list.map((a) => a.longestPauseMs)), format: seconds };
  const extra: Metric = measured.length
    ? { name: "Extra moves", trend: trend(measured.map((a) => Math.max(0, a.overhead)), "mean"), format: moves }
    : { name: "Moves", trend: trend(list.map((a) => a.moveCount), "mean"), format: moves };
  const first = (name: string): Metric => ({ name, trend: trend(list.map((a) => a.firstPair?.waitMs ?? undefined)), format: seconds });
  const waits = list.some((a) => a.secondPair)
    ? [first("Wait before the first pair"), { name: "Wait before the second pair", trend: trend(list.map((a) => a.secondPair?.waitMs ?? undefined)), format: seconds }]
    : list.some((a) => a.firstPair)
      ? [first("Wait before the pair")]
      : [];
  const all = judged
    ? // Waits and the stop first: what the verdict looks at first.
      [...waits, stop, ...(waits.length > 1 ? [] : [extra]), ...(!waits.length && list.at(-1)?.planSeconds ? [look] : [])]
    : [look, ...(waits.length > 1 ? waits : [turning, ...(waits.length ? waits : [extra])])];
  return all.filter((m) => m.trend.now !== null);
}
