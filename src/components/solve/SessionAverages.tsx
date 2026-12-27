/**
 * SessionAverages — where the session stands: the current averages and how
 * far the best-founded one is from the goal (the sub-X time chosen, or the
 * next one below the usual). Averages that need more solves than there are
 * are left out rather than shown empty.
 */

import { memo } from "react";
import type { Level } from "../../logic/insights/levels";
import { ao100, ao12, ao5, ao50, best, formatTime } from "../../logic/statistics";

/** "Your ao12 is 0.9 s from sub-12." By the ao12, else the ao5. */
export function goalWords(times: number[], level: Level): string | null {
  const twelve = ao12(times);
  const now = twelve ?? ao5(times);
  if (now === null || !Number.isFinite(now)) return null;
  const over = now / 1000 - level;
  return over < 0 ? `Sub-${level} on average. Set a faster goal in Options.` : `Your ${twelve === null ? "ao5" : "ao12"} is ${Math.max(0.1, over).toFixed(1)} s from sub-${level}.`;
}

export const SessionAverages = memo(function SessionAverages({ values, level }: { values: number[]; /** Null: a session that counts turns. */ level: Level | null }) {
  const show = (v: number) => (!Number.isFinite(v) ? "DNF" : level === null ? v.toFixed(1) : formatTime(v / 1000));
  const rows = [
    ["ao5", ao5(values)],
    ["ao12", ao12(values)],
    ["ao50", ao50(values)],
    ["ao100", ao100(values)],
    ["best", best(values)],
  ].filter((r): r is [string, number] => r[1] !== null);
  if (values.length < 5) {
    const left = 5 - values.length;
    return <p data-now="hint" className="text-[18px] text-gray-400">{values.length === 0 ? "Follow the scramble. The time starts with your first turn after it." : `Solve ${["", "one", "two", "three", "four"][left]} more for your first average.`}</p>;
  }
  const goal = level === null ? null : goalWords(values, level);
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
      {rows.map(([name, v]) => (
        <div key={name} className="text-[15px] leading-tight text-gray-400">
          {name}
          <span className="block text-[22px] font-semibold text-gray-100 tabular-nums">{show(v)}</span>
        </div>
      ))}
      {goal && <p className="text-[18px] text-gray-300 tabular-nums">{goal}</p>}
    </div>
  );
});
