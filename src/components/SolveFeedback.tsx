/**
 * SolveFeedback — the just-finished solve, judged: how it compares with the
 * usual ("−0.70 vs your usual 15.10"), one sentence on what was good and
 * what held it back, at most 2 ✓ and 3 ✗ rows ranked by seconds (1 ✓ and
 * 2 ✗ on phones), and the solve's SolveTimeline. Everything comes from the
 * insight engine (hooks/useSolveInsights), no storage read; only the late
 * pair line below waits for the solver worker (useSolverFacts).
 *
 * Rendered in TrainerPanel's `summary` slot, under the scramble, while the
 * last result is held; the first move of the next scramble dismisses it
 * (SolvePage). That slot is one button that opens the full analysis: rows,
 * pins and blocks here are plain elements whose click only records where to
 * open it (`onPick`) and then bubbles on to that button.
 *
 * While earlier solves of the same kind are still being read (the
 * background backfill), the numbers would move: it says "Comparing with
 * your earlier solves…" and draws the timeline without differences (UX S1).
 * A Session focus topic left out of the rows is named in one muted line
 * (UX M2). A pair that took too many moves (the solver's count, a moment
 * later — user feedback 5) is an unnumbered ✗ row after the others, as in
 * the analysis, never a reordering of them.
 *
 * Memoised (review A1): the Solve page re-renders every frame while the
 * timer runs or inspection counts down, with this still held; give it a
 * stable `onPick`.
 */

import { memo, useMemo } from "react";
import type { SolveRecord } from "../types/solve";
import type { FocusTarget, TimelineModel, VerdictItem } from "../logic/insights/types";
import { buildTimeline } from "../logic/insights/timelineModel";
import { ordinal, sec } from "../logic/insights/verdict";
import { currentBoundaries, useSolveInsights } from "../hooks/useSolveInsights";
import { useSolverFacts } from "../hooks/useSolverFacts";
import type { PairEfficiency } from "../logic/insights/pairEfficiency";
import { pairMovesItems } from "../logic/insights/pairMovesItems";
import { SolveTimeline } from "./SolveTimeline";

interface SolveFeedbackProps {
  record: SolveRecord;
  /** A move-count-only session: just "n turns · method". */
  moveCountOnly?: boolean;
  /** Called on a tap of a row, pin or block, before the click bubbles on (and opens the analysis). */
  onPick?: (target: FocusTarget) => void;
}

/** Phones show this many ✓ / ✗ rows; the rest are counted in the "more" line. */
const PHONE_GOOD = 1;
const PHONE_BAD = 2;

const MINUS = "−";

function MoreLine({ good, bad, className }: { good: number; bad: number; className: string }) {
  if (good <= 0 && bad <= 0) return null;
  const parts = [good > 0 ? `${good} more ✓` : null, bad > 0 ? `${bad} more ✗` : null].filter(Boolean);
  return <p className={`text-xs text-gray-500 text-center ${className}`}>{parts.join(" · ")}</p>;
}

function GoodRow({ item, phoneHidden, onPick }: { item: VerdictItem; phoneHidden: boolean; onPick?: (t: FocusTarget) => void }) {
  return (
    <div
      onClick={() => onPick?.({ itemId: item.id })}
      className={`${phoneHidden ? "hidden sm:flex" : "flex"} items-center gap-2 min-h-8 sm:min-h-0 py-0.5 text-sm`}
    >
      <span className="w-4 shrink-0 text-center font-bold" style={{ color: "var(--insight-fast)" }}>
        ✓
      </span>
      <span className="flex-1 min-w-0 truncate text-gray-200">{item.title}</span>
      <span className="font-mono tabular-nums" style={{ color: "var(--insight-fast)" }}>
        {MINUS}
        {sec(item.ms)} s
      </span>
    </div>
  );
}

/** A ✗ row: numbered like its pin; `n` null for a late item (no pin). On a PB: gray, and only the first one says "Next:". */
function BadRow({ item, n, first, pb, phoneHidden, onPick }: { item: VerdictItem; n: number | null; first: boolean; pb: boolean; phoneHidden: boolean; onPick?: (t: FocusTarget) => void }) {
  const colour = pb ? undefined : "var(--insight-slow)";
  return (
    <div
      onClick={() => onPick?.({ itemId: item.id })}
      className={`${phoneHidden ? "hidden sm:flex" : "flex"} items-center gap-2 min-h-8 sm:min-h-0 py-0.5 text-sm`}
    >
      {pb && n === 1 ? (
        <span className="shrink-0 text-gray-400">Next:</span>
      ) : n === null || pb ? (
        <span className="size-4 shrink-0" />
      ) : (
        <span className="size-4 shrink-0 rounded-full grid place-items-center text-[10px] font-bold font-mono text-gray-950" style={{ background: colour }}>
          {n}
        </span>
      )}
      <span className={`flex-1 min-w-0 truncate ${first && !pb ? "font-semibold text-white" : pb ? "text-gray-400" : "text-gray-200"}`}>{item.title}</span>
      {item.show === "repeat" && (
        <span className="shrink-0 text-xs text-gray-400" title={`${ordinal(item.streak)} solve in a row`}>
          {ordinal(item.streak)} ×
        </span>
      )}
      <span className={`font-mono tabular-nums ${pb ? "text-gray-400" : ""}`} style={{ color: colour }}>
        +{sec(item.ms)} s
      </span>
    </div>
  );
}

/** The timeline with no judgement: stage colours and times only. */
export function plainTimeline(m: TimelineModel): TimelineModel {
  return {
    ...m,
    pins: [],
    ghost: [],
    blocks: m.blocks.map(({ itemId: _, ...b }) => b),
    groups: m.groups.map(({ itemId: _, ...g }) => ({ ...g, tone: g.tone === "broken" ? g.tone : "neutral", showDelta: false })),
  };
}

export const SolveFeedback = memo(function SolveFeedback({ record, moveCountOnly = false, onPick }: SolveFeedbackProps) {
  const { facts, baselines, verdict, pending } = useSolveInsights(moveCountOnly ? null : record);
  const boundaries = useMemo(() => currentBoundaries(record), [record]);
  const solverFacts = useSolverFacts(record, boundaries, facts);
  const pairEfficiency = solverFacts?.pairEfficiency ?? null;
  const late = useMemo(
    () => (facts && !moveCountOnly && record.method === "CFOP" ? pairMovesItems(record, facts, pairEfficiency) : []),
    [record, facts, pairEfficiency, moveCountOnly]
  );
  const comparing = pending && !!verdict && verdict.state !== "broken" && verdict.state !== "dnf";
  const model = useMemo(() => {
    if (!facts || !verdict) return null;
    const m = buildTimeline(record, facts, baselines, verdict, "usual");
    if (comparing) return plainTimeline(m);
    // A PB: no orange — the one ✗ left is a neutral "Next:".
    return verdict.state === "pb" ? { ...m, pins: [], blocks: m.blocks.map(({ itemId: _, ...b }) => b) } : m;
  }, [record, facts, baselines, verdict, comparing]);

  if (moveCountOnly) {
    return (
      <p className="text-sm font-mono tabular-nums text-gray-400 tracking-wide">
        {record.moveCount} turns · {record.method}
      </p>
    );
  }
  if (!facts || !verdict || !model) {
    return (
      <p className="text-sm font-mono tabular-nums text-gray-400 tracking-wide">
        {record.tps.toFixed(2)} TPS · {record.moveCount} turns
      </p>
    );
  }

  const pb = verdict.state === "pb";
  const { good, bad } = comparing ? { good: [], bad: [] } : verdict;
  // the solver's late items: after the ✗ rows, unnumbered, as in the analysis
  const lateRows = comparing ? [] : late;
  const phoneMoreGood = verdict.moreGood + Math.max(0, good.length - PHONE_GOOD);
  const phoneMoreBad = verdict.moreBad + Math.max(0, bad.length - PHONE_BAD);

  return (
    <div className="w-full max-w-2xl flex flex-col items-stretch gap-3">
      <div className="flex flex-col items-center gap-1 text-center">
        {comparing ? (
          <p className="text-sm text-gray-400">Comparing with your earlier solves…</p>
        ) : (
          verdict.subline && <p className="text-sm font-mono tabular-nums text-gray-400">{verdict.subline}</p>
        )}
        {/* two lines reserved, so a long headline does not push the timer and cube down (UX nit 7) */}
        <p
          className={`min-h-12 sm:min-h-14 text-base sm:text-lg font-semibold text-balance ${pb ? "" : "text-white"} ${comparing ? "opacity-40" : ""}`}
          style={pb ? { color: "var(--insight-fast)" } : undefined}
        >
          {comparing ? `${sec(record.timeMs)} s` : verdict.headline}
        </p>
        {!comparing && verdict.focus && (
          <p className="text-xs text-gray-400">
            Session focus: {verdict.focus.title} — {verdict.focus.streak} solves in a row · {sec(verdict.focus.ms, 1)} s this solve
          </p>
        )}
      </div>
      {(good.length > 0 || bad.length > 0 || lateRows.length > 0) && (
        <div className={`grid gap-x-6 gap-y-0.5 ${good.length > 0 && bad.length + lateRows.length > 0 ? "sm:grid-cols-2" : ""}`}>
          {good.length > 0 && (
            <div className="flex flex-col">
              {good.map((item, i) => (
                <GoodRow key={item.id} item={item} phoneHidden={i >= PHONE_GOOD} onPick={onPick} />
              ))}
            </div>
          )}
          {bad.length + lateRows.length > 0 && (
            <div className={`flex flex-col ${good.length > 0 ? "sm:border-l sm:border-white/10 sm:pl-6" : ""}`}>
              {bad.map((item, i) => (
                <BadRow key={item.id} item={item} n={i + 1} first={i === 0} pb={pb} phoneHidden={i >= PHONE_BAD} onPick={onPick} />
              ))}
              {lateRows.map((item) => (
                <BadRow key={item.id} item={item} n={null} first={false} pb={pb} phoneHidden={false} onPick={onPick} />
              ))}
            </div>
          )}
        </div>
      )}
      {!comparing && <MoreLine good={phoneMoreGood} bad={phoneMoreBad} className="sm:hidden" />}
      {!comparing && <MoreLine good={verdict.moreGood} bad={verdict.moreBad} className="hidden sm:block" />}
      <SolveTimeline model={model} variant="strip" onPick={onPick} />
    </div>
  );
});
