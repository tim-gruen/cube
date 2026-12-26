/**
 * SolveResult — the finished solve, to be read in two seconds from half a
 * metre with the cube in hand: the time, what cost the most, what to do next
 * time, and the solve as a line (docs/coach/02-design.md). Everything else
 * about it is in the analysis, one tap away: anywhere here opens it, a stage
 * opens it at that stage. The time shrinks with a low window, so that the
 * line and the session's next step stay in view on a small laptop.
 *
 * During a focus set the two sentences are the set's: passed or missed, and
 * what to try. While old solves are still being read in the background the
 * sentences would change under the reader's eyes, so they wait.
 */

import { memo, useMemo } from "react";
import type { FocusTarget } from "../../logic/insights/types";
import { useFocusSet } from "../../hooks/useFocusSet";
import { useTakeaway } from "../../hooks/useTakeaway";
import { goalById } from "../../logic/focusSet/goals";
import { solveWords } from "../../logic/focusSet/words";
import { lineScale, solveLineParts } from "../../logic/insights/solveLineParts";
import { stagesOf } from "../../logic/insights/solveStages";
import { formatTime } from "../../logic/statistics";
import type { SolveRecord } from "../../types/solve";
import { SolveLine } from "../SolveLine";
import { shadesOf, stageGroupLabel } from "../stageGroups";

export const SolveResult = memo(function SolveResult({ record, moveCountOnly, onOpen }: { record: SolveRecord; moveCountOnly: boolean; onOpen: (focus?: FocusTarget) => void }) {
  const set = useFocusSet();
  const judged = set?.results.find((r) => r.solveId === record.id) ?? null;
  const costs = judged ? goalById(set!.goal)?.costs : undefined;
  const { facts, takeaway, level, pending } = useTakeaway(moveCountOnly ? null : record, { about: judged ? costs : undefined });
  const goalMs = level * 1000;
  const scaleMs = lineScale(goalMs, record.timeMs);
  const span = takeaway?.span ?? null;
  const parts = useMemo(() => (facts ? solveLineParts(record, facts, shadesOf, span, { goalMs, scaleMs }) : []), [record, facts, span, goalMs, scaleMs]);
  const stages = useMemo(() => (facts ? stagesOf(facts.units) : []), [facts]);

  const words = judged
    ? solveWords(set!, judged, takeaway && takeaway.id !== "clean" ? takeaway.next : null)
    : pending
      ? { what: "Reading your earlier solves…", next: null }
      : takeaway;

  return (
    <div onClick={() => onOpen()} className="flex w-full cursor-pointer flex-col items-start gap-4 text-left">
      <div className="flex flex-wrap items-end gap-x-6">
        <p className="time-hero -ml-[0.045em] text-[clamp(4.5rem,min(17vw,15vh),8.5rem)] text-white">
          {moveCountOnly ? record.moveCount : formatTime(record.timeMs / 1000)}
          {moveCountOnly && <span className="ml-4 text-[28px] tracking-normal text-gray-400">turns</span>}
        </p>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          aria-label="Open solve analysis"
          className="min-h-11 text-[15px] text-gray-400 underline decoration-gray-600 underline-offset-4 hover:text-white"
        >
          Full analysis
        </button>
      </div>
      {words && (
        <div className="max-w-[50rem]">
          <p className="text-[24px] leading-snug font-semibold text-balance text-white sm:text-[28px]">{words.what}</p>
          {words.next && <p className="mt-2 text-[20px] leading-snug text-pretty text-gray-300 sm:text-[22px]">{words.next}</p>}
        </div>
      )}
      {facts && (
        <div className="w-full">
          <SolveLine
            parts={parts}
            goalMs={goalMs}
            scaleMs={scaleMs}
            height={36}
            description={`${formatTime(record.timeMs / 1000)} s against a goal of ${level} s${words ? `. ${words.what}` : ""}`}
          />
          <div className="mt-2 flex" style={{ width: `${(record.timeMs / scaleMs) * 100}%` }}>
            {stages.map((s) => (
              <button
                key={s.group}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen({ unit: s.unit });
                }}
                aria-label={`Open the analysis at ${stageGroupLabel(s.group)}`}
                className="min-h-11 min-w-max shrink-0 pr-2 text-left text-[15px] leading-tight text-gray-400 hover:text-white sm:text-[18px]"
                style={{ flex: `${Math.max(1, s.ms)} 1 0` }}
              >
                {stageGroupLabel(s.group)}
                <span className="block font-semibold text-gray-100 tabular-nums">{s.skip ? "skip" : formatTime(s.ms / 1000)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
