/**
 * SessionFocusCard — what to train this sitting, above the recent solves:
 * the #1 lever of the rolling window (insights/trends pickFocus — your last
 * TREND_WINDOW solves, the part of the solve that would give back the most
 * seconds a solve at your own best quarter), with its trend line, and the
 * matching trainer. "All levers" opens Stats → What to train.
 *
 * Anti-nag, as before: only in a sitting (the newest solve less than 30
 * minutes ago — the card goes when that passes, also on an idle page), only
 * from the FOCUS_AFTER + 1-th solve of the sitting on, only for a lever worth
 * FOCUS_MIN_MS a solve, and the lever shown stays while it is still close to
 * the top (no new topic every solve; not while the backfill still runs).
 *
 * The per-solve verdict still moves a ✗ flagged more than FOCUS_AFTER solves
 * in a row out of its rows (verdict.ts, `focus`): the card names it too — as
 * its streak line when it is the same topic as the lever, else on a line of
 * its own — so it never just disappears.
 *
 * `SessionFocusSlot` judges the newest solve itself, so a backfill step
 * re-renders this slot, not the whole Solve page (code review S5); memoised,
 * so the Solve page's per-frame timer renders pass it by (review A1).
 */

import { memo, useEffect, useMemo, useState } from "react";
import type { Verdict } from "../logic/insights/types";
import { FOCUS_AFTER } from "../logic/insights/types";
import type { SolveRecord } from "../types/solve";
import { currentBoundaries, useSolveInsights } from "../hooks/useSolveInsights";
import { useTrends } from "../hooks/useTrends";
import { resolveDrill } from "../services/insightDrill";
import { resolveLeverDrill } from "../services/trendDrill";
import { getSolves } from "../services/solveStore";
import { openWhatToTrain } from "../services/statsView";
import { type Lever, type LeverId, leverOfVerdict, pickFocus } from "../logic/insights/trends";
import { sec, signed } from "../logic/insights/verdict";
import { Sparkline } from "./WhatToTrain";

/** The card shows for this long after the newest solve. */
const SITTING_SHOWN_MS = 30 * 60 * 1000;

interface SessionFocusCardProps {
  lever: Lever | null;
  /** The verdict's streak topic (a ✗ more than FOCUS_AFTER solves in a row), if any. */
  streak: NonNullable<Verdict["focus"]> | null;
  /** Opens the trainer / drill; omit to hide the button. */
  onTrain?: () => void;
  /** The button's text ("Train · F2L from a recent cross"). */
  trainLabel?: string;
}

export function SessionFocusCard({ lever, streak, onTrain, trainLabel = "Train" }: SessionFocusCardProps) {
  const sameTopic = !!lever && !!streak && leverOfVerdict(streak.id) === lever.id;
  const trendWord = lever?.trend === "worse" ? "▲ slower than usual" : lever?.trend === "better" ? "▼ faster than usual" : null;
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
      <span className="text-sm font-semibold text-white leading-snug">{lever ? lever.title : streak!.title}</span>
      {lever ? (
        <>
          <span className="text-xs text-gray-400 tabular-nums" title={`Your last ${lever.points.length} solves: each one at least as fast as your best quarter would give back this much a solve`}>
            Worth {sec(lever.gainOwnMs, 1)} s a solve
          </span>
          <span className="text-[11px] text-gray-500 font-mono tabular-nums">
            now {sec(lever.recentMs)} · best ¼ {sec(lever.bestQuarterMs)}
          </span>
          <Sparkline lever={lever} height={22} />
          {trendWord && (
            <span className="text-[11px] tabular-nums" style={{ color: lever.trend === "worse" ? "var(--insight-slow)" : "var(--insight-fast)" }}>
              {trendWord} ({signed(lever.deltaMs!)} s)
            </span>
          )}
          {streak && (
            <span className="text-[11px] text-gray-400 leading-snug tabular-nums">
              {sameTopic ? `${streak.streak} solves in a row · ${sec(streak.ms, 1)} s this solve` : `Also ${streak.streak} in a row: ${streak.title}`}
            </span>
          )}
        </>
      ) : (
        <span className="text-xs text-gray-400 tabular-nums">
          {streak!.streak} solves in a row · {sec(streak!.ms, 1)} s this solve
        </span>
      )}
      {onTrain && (
        <button onClick={onTrain} className="btn-secondary self-start mt-0.5">
          {trainLabel}
        </button>
      )}
      {lever && (
        <button onClick={openWhatToTrain} className="self-start text-[11px] font-semibold text-gray-400 hover:text-white transition-colors">
          All levers →
        </button>
      )}
    </div>
  );
}

/** The lever the card showed last (kept while close to the top: pickFocus). */
let shownLever: LeverId | null = null;

/** The focus card for the newest solve, shown for 30 minutes after it; nothing when there is no focus. */
export const SessionFocusSlot = memo(function SessionFocusSlot({ newest }: { newest: SolveRecord | null }) {
  const { facts, verdict } = useSolveInsights(newest);
  const { trends, pending } = useTrends({ population: facts && !facts.isDNF ? facts.population : null });
  // the sitting is over 30 minutes after the newest solve: re-render then, so the card goes on an idle page too
  const [, setTick] = useState(0);
  const endedAt = newest?.endedAt ?? 0;
  const live = !!newest && Date.now() - endedAt < SITTING_SHOWN_MS;
  useEffect(() => {
    if (!live) return;
    const t = setTimeout(() => setTick((n) => n + 1), endedAt + SITTING_SHOWN_MS - Date.now() + 50);
    return () => clearTimeout(t);
  }, [live, endedAt]);

  const lever = useMemo(() => {
    if (!live || !trends || trends.sittingN <= FOCUS_AFTER) return null;
    // while earlier solves are still being worked out, the ranking is not settled: nothing is kept
    if (pending) return pickFocus(trends, null);
    const l = pickFocus(trends, shownLever);
    shownLever = l?.id ?? shownLever;
    return l;
  }, [live, trends, pending]);
  const streak = live && verdict?.focus ? verdict.focus : null;

  const drill = useMemo(() => {
    if (lever) return resolveLeverDrill(lever, getSolves());
    if (streak?.drill && newest) return resolveDrill(streak.drill, newest, currentBoundaries(newest), null);
    return null;
  }, [lever, streak?.drill, newest]);
  if (!lever && !streak) return null;
  return <SessionFocusCard lever={lever} streak={streak} onTrain={drill && !drill.disabled ? drill.run : undefined} trainLabel={drill?.label} />;
});
