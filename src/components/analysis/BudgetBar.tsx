/**
 * BudgetBar — "Where the seconds went": the solve split into turning,
 * waiting (by where it happened: before pairs, OLL recognition…) and
 * mistakes, as one stacked bar that sums to the solve time, and a table of
 * the waiting categories with the difference to the user's usual —
 * coloured only when it passes the verdict's thresholds.
 *
 * A gyroscope solve has one more category, "Cube rotations": the time
 * between moves its y regrips of the cross / F2L took, out of those pauses
 * and the turn allowance (insights/rotations.ts) — compared, like those
 * pauses, with solves that have rotation data only (baselines.ts). It is
 * counted in the header's Waiting.
 */

import type { Baselines, IdleCategory, SolveFacts } from "../../logic/insights/types";
import { MIN_SAMPLES } from "../../logic/insights/types";
import { passesBad, passesGood, sec, signed } from "../../logic/insights/verdict";
import { idleValue } from "../../logic/insights/baselines";

interface BudgetBarProps {
  facts: SolveFacts;
  baselines: Baselines | null;
}

/** Solve order. */
const ORDER: readonly IdleCategory[] = ["cross_pause", "f2l_between", "f2l_inside", "rotation", "oll_recog", "pll_recog", "auf", "ll_inside", "step_look", "step_inside", "other"];
export const IDLE_LABEL: Record<IdleCategory, string> = {
  cross_pause: "Pauses in the cross",
  f2l_between: "Before F2L pairs",
  f2l_inside: "Inside F2L pairs",
  oll_recog: "OLL recognition",
  pll_recog: "PLL recognition",
  auf: "AUF turns",
  ll_inside: "Inside OLL / PLL",
  other: "Start / stop",
  step_look: "Before steps",
  step_inside: "Inside steps",
  rotation: "Cube rotations",
};
const IDLE_TITLE: Partial<Record<IdleCategory, string>> = {
  rotation: "Turning the cube between moves: y regrips in the cross and F2L, from the gyroscope (what overlapped a move counts as turning). Not in the pauses or in turning.",
};
const HATCH = "repeating-linear-gradient(135deg, var(--insight-slow) 0 3px, transparent 3px 6px)";
const pct = (ms: number, total: number) => `${((ms / Math.max(1, total)) * 100).toFixed(3)}%`;

export function BudgetBar({ facts, baselines }: BudgetBarProps) {
  const { turningMs, mistakesMs } = facts.budget;
  const idle = (c: IdleCategory) => idleValue(facts, c);
  const waitingMs = Object.values(facts.budget.idle).reduce((a, x) => a + (x ?? 0), 0);
  const total = facts.timeMs;
  const shown = ORDER.filter((c) => idle(c) >= 10); // a few ms is rounding, not a row
  const rows = [...shown].sort((a, b) => idle(b) - idle(a));

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-gray-300 font-mono tabular-nums">
        Turning {sec(turningMs)} s · Waiting {sec(waitingMs)} s{mistakesMs > 0 && <> · Mistakes {sec(mistakesMs)} s</>}
      </p>
      <div className="flex h-2.5 w-full gap-px rounded overflow-hidden">
        {turningMs > 0 && <div className="h-full bg-gray-400" style={{ width: pct(turningMs, total) }} title={`Turning ${sec(turningMs)} s`} />}
        {shown.map((c) => (
          <div
            key={c}
            className="h-full"
            style={{
              width: pct(idle(c), total),
              boxShadow: "inset 0 0 0 1.5px color-mix(in srgb, var(--color-gray-400) 70%, transparent)",
              // regrips: the waiting blocks' outline, a faint fill
              ...(c === "rotation" ? { background: "color-mix(in srgb, var(--color-gray-400) 22%, transparent)" } : {}),
            }}
            title={`${IDLE_LABEL[c]} ${sec(idle(c))} s`}
          />
        ))}
        {mistakesMs > 0 && <div className="h-full" style={{ width: pct(mistakesMs, total), backgroundImage: HATCH }} title={`Mistakes ${sec(mistakesMs)} s`} />}
      </div>
      {rows.length > 0 && (
        <table className="w-full text-xs">
          <tbody>
            {rows.map((c) => {
              const s = baselines?.idle[c];
              const have = !!s && (baselines?.n ?? 0) >= MIN_SAMPLES && s.n >= MIN_SAMPLES;
              const d = have ? idle(c) - s!.median : null;
              const slow = d !== null && passesBad(d, s!);
              const fast = d !== null && passesGood(-d, s!);
              return (
                <tr key={c} className="border-t border-white/[0.04]">
                  <td className="py-1 text-gray-400" title={IDLE_TITLE[c]}>
                    {IDLE_LABEL[c]}
                    {c === "rotation" && facts.rotation && (
                      <span className="ml-1.5 text-[10px] font-mono text-gray-500">
                        {facts.rotation.list.length}×
                      </span>
                    )}
                  </td>
                  <td className="py-1 w-16 text-right font-mono tabular-nums text-gray-200">{sec(idle(c))}</td>
                  <td
                    className={`py-1 w-24 text-right font-mono tabular-nums ${slow || fast ? "font-semibold" : "text-gray-500"}`}
                    style={slow ? { color: "var(--insight-slow)" } : fast ? { color: "var(--insight-fast)" } : undefined}
                  >
                    {d === null ? "" : `${d > 0 ? "▲" : d < 0 ? "▼" : ""} ${signed(d)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
