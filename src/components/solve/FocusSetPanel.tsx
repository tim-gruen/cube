/**
 * FocusSetPanel — the session's one next step: start a focus set, see how
 * the running one goes, or read how it ended (logic/focusSet).
 *
 * The goal offered first is the one with the most to win for this user now
 * (rankGoals: the Session focus lever if it has a goal, else the wait
 * furthest over its target), with the number it is based on. The others sit
 * behind "Another goal".
 *
 * A dot for each solve: full for passed, an empty ring for missed, small for
 * still to do, so the shapes say it without the colour.
 */

import { memo, useMemo, useState } from "react";
import { useFocusSet } from "../../hooks/useFocusSet";
import { useInsightsVersion } from "../../hooks/useSolveInsights";
import { useLevelChoice } from "../../hooks/useTakeaway";
import { useTrends } from "../../hooks/useTrends";
import { type FocusSet, judged, markText, rankGoals, room, SET_SIZE, summarise } from "../../logic/focusSet/focusSet";
import { type FocusGoal, GOALS, goalById, MEASURES } from "../../logic/focusSet/goals";
import { nextWords, progressWords, startLabel, summaryWords } from "../../logic/focusSet/words";
import { pickFocus } from "../../logic/insights/trends";
import { recentFacts, start, stop } from "../../services/focusSet";
import { goalLevel } from "../../services/goalLevel";

const PRIMARY = "min-h-12 rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white active:scale-[0.98]";
const QUIET = "min-h-12 px-2 text-[15px] text-gray-400 underline decoration-gray-600 underline-offset-4 hover:text-white";

function Dots({ set }: { set: FocusSet }) {
  const rs = judged(set);
  return (
    <div role="img" aria-label={progressWords(set)} className="flex flex-wrap items-center gap-2.5">
      {Array.from({ length: Math.max(set.size, rs.length) }, (_, i) => {
        const r = rs[i];
        return (
          <span key={i} className="grid size-5 place-items-center">
            {!r ? (
              <span className="size-1.5 rounded-full bg-gray-600" />
            ) : r.pass ? (
              <span className="size-5 rounded-full" style={{ background: "var(--insight-fast)" }} />
            ) : (
              <span className="size-5 rounded-full border-[3px]" style={{ borderColor: "var(--insight-slow)" }} />
            )}
          </span>
        );
      })}
    </div>
  );
}

function Running({ set }: { set: FocusSet }) {
  return (
    <section aria-label="Focus set" className="flex flex-col items-start gap-3">
      <p className="text-[22px] font-semibold text-white">{set.title}</p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Dots set={set} />
        <span className="text-[18px] text-gray-300 tabular-nums">{progressWords(set)}</span>
        <button onClick={stop} className={QUIET}>
          Stop the set
        </button>
      </div>
    </section>
  );
}

function Ended({ set }: { set: FocusSet }) {
  const x = summarise(set);
  const goal = goalById(set.goal);
  return (
    <section aria-label="Focus set finished" className="flex flex-col items-start gap-3">
      <p className="text-[22px] font-semibold text-white">{summaryWords(set)}</p>
      <Dots set={set} />
      <p className="text-[18px] text-gray-300">{nextWords(set)}</p>
      <div className="flex flex-wrap items-center gap-x-4">
        {goal && (
          <button onClick={() => start({ goal, solves: set.size, mark: x.nextMark })} className={PRIMARY}>
            Start {set.size} solves at {markText(x.nextMark)}
          </button>
        )}
        <button onClick={stop} className={QUIET}>
          Done with sets
        </button>
      </div>
    </section>
  );
}

/** What the offer is based on: "Your longest wait before a pair is usually 1.1 s." */
function because(goal: FocusGoal, usual: number | null): string {
  if (usual === null) return "";
  const name = MEASURES[goal.measure].name;
  return `Your ${name[0].toLowerCase()}${name.slice(1)} is usually ${markText(usual)}.`;
}

function Offer() {
  const v = useInsightsVersion();
  const choice = useLevelChoice();
  const { trends } = useTrends({ population: null });
  const [open, setOpen] = useState(false);
  const { goals, usual } = useMemo(() => {
    const recent = recentFacts();
    const level = goalLevel();
    const goals = rankGoals(GOALS, level, recent, pickFocus(trends)?.id ?? null);
    const over = room(goals[0], level, recent);
    return { goals, usual: over === null ? null : over + goals[0].target(level) };
    // `v`, `choice`: the facts and the level are read from their stores
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, choice, trends]);
  const [first, ...others] = goals;
  return (
    <section aria-label="Focus set" className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button onClick={() => start({ goal: first })} className={PRIMARY}>
          {startLabel(first, SET_SIZE)}
        </button>
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className={QUIET}>
          Another goal
        </button>
      </div>
      {usual !== null && !open && <p className="text-[15px] text-gray-400">{because(first, usual)}</p>}
      {open && (
        <ul className="flex flex-col items-start">
          {others.map((g) => (
            <li key={g.id}>
              <button onClick={() => start({ goal: g })} className="min-h-11 text-left text-[18px] text-gray-200 hover:text-white hover:underline">
                {startLabel(g, SET_SIZE)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export const FocusSetPanel = memo(function FocusSetPanel() {
  const set = useFocusSet();
  if (!set) return <Offer />;
  return set.endedAt === null ? <Running set={set} /> : <Ended set={set} />;
});
