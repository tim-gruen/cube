/**
 * SolveResult — the finished solve, to be read in two seconds from half a
 * metre with the cube in hand: the time and the solve as a line
 * (docs/coach/02-design.md). Everything else about it is in the analysis, one
 * tap away: anywhere here opens it, a stage opens it at that stage. The time
 * shrinks with a low window, so that the line and the session's next step
 * stay in view on a small laptop. The time stands at the top of its place and
 * the line at the bottom, with or without words between them.
 *
 * One solve is noise, so mostly there are no words. They come when this solve
 * completes a pattern over the last ones (services/solveFeedback), when it is
 * out of the ordinary itself (a best, a big mistake, lost turns), and during a
 * focus set: passed or missed, and what to try.
 *
 * A solve for the cross always has words: its cross and what came after it
 * (logic/crossTraining/crossSolves).
 *
 * `bare`, in a block of the coach: nothing to open.
 *
 * After a solve that was slow on purpose there are only the words: a time would
 * ask for the very hurry the set is there to take away.
 */

import { HERO } from "../practice/layout";
import { memo, useEffect, useMemo } from "react";
import type { FocusTarget } from "../../logic/insights/types";
import { useFocusSet } from "../../hooks/useFocusSet";
import { useTakeaway } from "../../hooks/useTakeaway";
import { goalById } from "../../logic/focusSet/goals";
import { type CostId, turnsMissing } from "../../logic/insights/takeaway";
import { crossWords, readCrossSolve } from "../../logic/crossTraining/crossSolves";
import { setOf } from "../../services/focusSet";
import { feedbackOf } from "../../services/solveFeedback";
import { insideStopOf } from "../../services/f2lPatterns";
import { rowOfSolve } from "../../services/coachData";
import { say } from "../../services/voice";
import { longestStop } from "../../logic/coach/progress";
import { solveWords } from "../../logic/focusSet/words";
import { lineScale, solveLineParts } from "../../logic/insights/solveLineParts";
import { stagesOf } from "../../logic/insights/solveStages";
import { formatTime } from "../../logic/statistics";
import type { SolveRecord } from "../../types/solve";
import { SolveLine } from "../SolveLine";
import { shadesOf, stageGroupLabel } from "../stageGroups";
import { Named } from "../practice/Named";

const MISTAKE: CostId[] = ["mistake"];
const STOP: CostId[] = ["pair_stop"];

export const SolveResult = memo(function SolveResult({ record, moveCountOnly, slow, onOpen, bare = false }: { record: SolveRecord; moveCountOnly: boolean; /** On purpose. */ slow: boolean; onOpen: (focus?: FocusTarget) => void; bare?: boolean }) {
  useFocusSet();
  // the next set may have begun with this one's last solve
  const set = setOf(record.id);
  const judged = set?.results.find((r) => r.solveId === record.id) ?? null;
  const measure = judged?.pass === false && !judged.missedGuard ? set!.rules[0].measure : null;
  const where = useMemo(() => {
    const row = measure === "f2l_stop" ? rowOfSolve(record) : null;
    return row && longestStop(row);
  }, [measure, record]);
  const costs = where?.inside ? STOP : judged ? goalById(set!.goal)?.costs : undefined;
  const feedback = moveCountOnly ? null : feedbackOf(record.id);
  const about = judged ? costs : feedback?.exception === null ? feedback.costs : feedback?.exception === "mistake" ? MISTAKE : undefined;
  const { facts, takeaway, level } = useTakeaway(moveCountOnly ? null : record, { about });
  const goalMs = level * 1000;
  const scaleMs = lineScale(goalMs, record.timeMs);
  // the line only marks what the words are about
  const span = (about && takeaway?.span) ?? null;
  const parts = useMemo(() => (facts ? solveLineParts(record, facts, shadesOf, span, { goalMs, scaleMs }) : []), [record, facts, span, goalMs, scaleMs]);
  const stages = useMemo(() => (facts ? stagesOf(facts.units) : []), [facts]);

  const inside = measure === "f2l_inside" || !!where?.inside;
  const stop = useMemo(() => (inside ? insideStopOf(record) : null), [inside, record]);
  const cross = useMemo(() => (record.crossPractice ? crossWords(readCrossSolve(record)) : null), [record]);
  const words = record.crossPractice
    ? (cross ?? (takeaway && record.moves.length > 0 && turnsMissing(record) ? { what: takeaway.what, next: null } : null))
    : judged
    ? solveWords(set!, judged, takeaway?.id === "mistake" ? takeaway.what : null, stop, where)
    : feedback?.exception === null
      ? feedback
      : feedback?.exception === "mistake"
        ? takeaway && { what: takeaway.what, next: null }
        : feedback && takeaway && (feedback.exception === "missing" || takeaway.best)
          ? { what: takeaway.what, next: null }
          : null;

  // read out once, when it appears
  useEffect(() => {
    // in a set a passed solve needs no words: the hands may go on
    if (moveCountOnly || judged?.pass) return;
    say([slow ? null : `${(record.timeMs / 1000).toFixed(1)}.`, words?.what, words?.next].filter(Boolean).join(" "), judged ? "missed" : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.id]);

  if (slow)
    return (
      <div data-now="words" className="flex w-full max-w-[50rem] flex-col items-start gap-3">
        <p className="text-[28px] font-semibold leading-tight text-balance text-white sm:text-[40px]"><Named>{words?.what ?? "This one could not be read."}</Named></p>
        {words?.next && <p className="text-[22px] leading-snug text-pretty text-gray-300"><Named>{words.next}</Named></p>}
      </div>
    );
  if (bare)
    return (
      <div className="flex w-full flex-col items-start justify-between gap-4">
        <p data-now="result" className={`${HERO} text-white`}>{moveCountOnly ? record.moveCount : formatTime(record.timeMs / 1000)}</p>
        {words && (
          <div data-now="words" className="max-w-[50rem]">
            <p className="text-[24px] leading-snug font-semibold text-balance text-white sm:text-[28px]"><Named>{words.what}</Named></p>
            {words.next && <p className="mt-2 text-[20px] leading-snug text-pretty text-gray-300 sm:text-[22px]"><Named>{words.next}</Named></p>}
          </div>
        )}
        {facts && (
          <div data-now="line" className="w-full">
            <SolveLine parts={parts} goalMs={goalMs} scaleMs={scaleMs} height={36} description={`${formatTime(record.timeMs / 1000)} s against a goal of ${level} s${words ? `. ${words.what}` : ""}`} />
          </div>
        )}
      </div>
    );
  return (
    <div onClick={() => onOpen()} className="flex w-full cursor-pointer flex-col items-start justify-between gap-4 text-left">
      <div className="flex flex-wrap items-end gap-x-6">
        <p data-now="result" className="time-hero -ml-[0.045em] text-[clamp(4.5rem,min(17vw,15vh),8.5rem)] text-white">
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
        <div data-now="words" className="max-w-[50rem]">
          <p className="text-[24px] leading-snug font-semibold text-balance text-white sm:text-[28px]"><Named>{words.what}</Named></p>
          {words.next && <p className="mt-2 text-[20px] leading-snug text-pretty text-gray-300 sm:text-[22px]"><Named>{words.next}</Named></p>}
        </div>
      )}
      {facts && (
        <div data-now="line" className="w-full">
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
                <Named>{stageGroupLabel(s.group)}</Named>
                <span className="block font-semibold text-gray-100 tabular-nums">{s.skip ? "skip" : formatTime(s.ms / 1000)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
