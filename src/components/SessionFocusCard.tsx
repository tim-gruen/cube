/**
 * SessionFocusCard — the one topic that keeps coming back this sitting (a ✗
 * flagged four or more solves in a row), above the recent solves. Once a
 * topic is here it leaves the per-solve rows and the headline, so the Solve
 * page stops repeating it; the card says how long the streak is and offers
 * the matching trainer.
 *
 * `SessionFocusSlot` judges the newest solve itself, so a backfill step
 * re-renders this slot, not the whole Solve page (code review S5); memoised,
 * so the Solve page's per-frame timer renders pass it by (review A1).
 */

import { memo, useMemo } from "react";
import type { Verdict } from "../logic/insights/types";
import type { SolveRecord } from "../types/solve";
import { currentBoundaries, useSolveInsights } from "../hooks/useSolveInsights";
import { resolveDrill } from "../services/insightDrill";
import { sec } from "../logic/insights/verdict";

interface SessionFocusCardProps {
  focus: NonNullable<Verdict["focus"]>;
  /** Opens the trainer / drill for the topic; omit to hide the button. */
  onTrain?: () => void;
  /** The button's text, as in the analysis ("Train · this cross"). */
  trainLabel?: string;
}

export function SessionFocusCard({ focus, onTrain, trainLabel = "Train" }: SessionFocusCardProps) {
  return (
    <div
      className="w-full rounded-xl border p-3 flex flex-col gap-1.5"
      style={{
        borderColor: "color-mix(in srgb, var(--insight-slow) 35%, transparent)",
        background: "color-mix(in srgb, var(--insight-slow) 7%, transparent)",
      }}
    >
      <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "var(--insight-slow)" }}>
        Session focus
      </span>
      <span className="text-sm font-semibold text-white leading-snug">{focus.title}</span>
      <span className="text-xs text-gray-400 tabular-nums">
        {focus.streak} solves in a row · {sec(focus.ms, 1)} s this solve
      </span>
      {onTrain && (
        <button onClick={onTrain} className="btn-secondary self-start mt-0.5">
          {trainLabel}
        </button>
      )}
    </div>
  );
}

/** The focus card for the newest solve, shown for 30 minutes after it; nothing when there is no focus topic. */
export const SessionFocusSlot = memo(function SessionFocusSlot({ newest }: { newest: SolveRecord | null }) {
  const { verdict } = useSolveInsights(newest);
  const focus = newest && verdict?.focus && Date.now() - newest.endedAt < 30 * 60 * 1000 ? verdict.focus : null;
  const drill = useMemo(() => (focus?.drill && newest ? resolveDrill(focus.drill, newest, currentBoundaries(newest), null) : null), [focus?.drill, newest]);
  if (!focus) return null;
  return <SessionFocusCard focus={focus} onTrain={drill && !drill.disabled ? drill.run : undefined} trainLabel={drill?.label} />;
});
