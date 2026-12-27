/**
 * Coach: what to do today to get faster, from all your solves.
 *
 * Whoever opens it every evening has two questions: where do I stand, and what
 * do I do now? The average against the goal answers the first, today's session
 * and one button the second. All the rest is behind two folds. Nothing new on
 * this page unless something leaves it (docs/coach/14-critique-2.md).
 *
 * Thin: hooks/useCoach works it out, services/coachPlan keeps the plan.
 */

import { CheckupLine } from "../components/checkup/CheckupLine";
import { EveryPart, GoalLine } from "../components/coach/GoalLine";
import { FindingList, besides } from "../components/coach/Findings";
import { LookBack, Week } from "../components/coach/Review";
import { RotationQuestion } from "../components/coach/RotationQuestion";
import { Today, WhyAndHow, aboutToday } from "../components/coach/Today";
import { LookTogether } from "../components/example/Look";
import { useCoach } from "../hooks/useCoach";
import { MIN_SOLVES } from "../logic/checkup/measure";
import { type GoalChoice, MIN_GAP } from "../logic/coach/goal";
import { bestChange, changeText } from "../logic/coach/review";
import { drillOf } from "../logic/coach/session";
import { todayText } from "../logic/coach/today";
import type { StoredPlan } from "../logic/coach/types";
import { LEVELS } from "../logic/insights/levels";
import { setGoal } from "../services/coachPlan";
import { sessionState } from "../services/session";
import { openLookahead } from "../services/lookahead";
import { PAGE } from "../components/practice/layout";
import { Fold, More, QUIET } from "../components/coach/parts";
import { howOf, practiceKey } from "../logic/practice/howTo";
import { openTurns } from "../services/drillNav";
import { openTab } from "../services/tabNav";
import { Named } from "../components/practice/Named";

const s1 = (ms: number) => (ms / 1000).toFixed(1);
const weaknessOf = (plan: StoredPlan | null) => {
  const b = plan && drillOf(plan);
  return b ? { how: howOf(b), part: b.part } : null;
};

export default function CoachPage() {
  const c = useCoach();
  if (c.loading) return <main className="min-h-[60vh]" aria-busy="true" />;
  const avg = c.gap?.averageMs ?? c.progress.averageMs;
  // the distance is taken from the average as shown
  const over = avg === null ? 0 : Math.round(avg / 100) * 100 - c.level * 1000;
  const n = c.progress.solves;
  // of those it can read: a history without turns it can follow is no start
  const better = bestChange(c.practised);
  const missing = Math.max(1, MIN_GAP - c.usable);
  const title =
    c.gap && avg !== null
      ? over > 0
        ? `${s1(avg)} s. ${s1(over)} s to sub-${c.level}.`
        : avg > c.level * 1000 ? `${s1(avg)} s. Almost sub-${c.level}.` : `${s1(avg)} s. That is under ${c.level}.`
      : c.reading
        ? "Reading your solves"
        : `Solve ${missing} more and the coach can start`;

  const goal = (
    <label className="flex min-h-10 items-center gap-2 self-start text-[15px] text-gray-400">
      Goal
      <select
        value={c.choice ?? c.level}
        onChange={(e) => setGoal(e.target.value === "auto" ? "auto" : (Number(e.target.value) as GoalChoice))}
        className="min-h-10 rounded-lg bg-white/[0.06] px-3 text-[15px] font-semibold text-gray-100"
      >
        {LEVELS.map((l) => (
          <option key={l} value={l} className="bg-gray-900">
            Sub-{l}
          </option>
        ))}
        <option value="auto" className="bg-gray-900">
          Always the next step
        </option>
      </select>
    </label>
  );
  const others = besides(c.findings, c.plan, c.whys);
  const drill = c.plan && drillOf(c.plan);
  const about = c.plan && (drill ?? aboutToday(c.plan));
  const why = about && todayText(about, c.whys.get(practiceKey(about)) ?? about.why, c.rows, c.level);

  return (
    <main className={`${PAGE} flex flex-col gap-8 pb-10 sm:pt-8`}>
      {/* where you stand, and beside it what to do now: both and the button are in the window */}
      <div className="grid items-start gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      {c.gap ? (
        <div className="flex min-w-0 flex-col gap-5">
          <h1 data-now="title" className="text-[28px] font-semibold leading-tight tabular-nums text-white sm:text-[40px]">{title}</h1>
          <GoalLine gap={c.gap} />
          {why && <p data-now="why" className="max-w-prose text-lg leading-snug text-pretty text-gray-200"><Named>{why}</Named></p>}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <h1 data-now="title" className="max-w-xl text-[28px] font-semibold leading-tight text-white">{title}</h1>
          {!c.reading && (
            <>
              <p className="max-w-prose text-lg text-gray-300">
                {c.usable === 0 ? "Time your solves with the cube connected. " : `${c.usable} ${c.usable === 1 ? "solve" : "solves"} so far${avg !== null ? `, ${s1(avg)} s on average` : ""}. `}
                {c.unreadable > 0 && `${c.unreadable}${c.usable > 0 ? " more" : ""} ${c.unreadable === 1 ? "solve" : "solves"} ${c.unreadable === 1 ? "was" : "were"} saved without turns the coach can follow, so ${c.unreadable === 1 ? "it does" : "they do"} not count here. `}
                From {MIN_GAP} solves on you see here where your time goes and what to practise.
              </p>
              {goal}
            </>
          )}
        </div>
      )}
      {c.plan ? (
        <Today plan={c.plan} goal={goal} />
      ) : (
        c.reading && (
          <p role="status" className="text-lg tabular-nums text-gray-300">
            {c.reading.rest === "f2l" ? "Comparing your F2Ls." : c.reading.rest === "turning" ? "Looking at how you turn." : `${c.reading.done} of ${c.reading.total} solves read.`} Today's plan comes next.
          </p>
        )
      )}
      </div>
      {c.gap && !c.reading && <RotationQuestion />}
      {c.gap && !c.reading && c.plan && (
        <>
          {drill && c.usable >= MIN_SOLVES && sessionState(c.plan) === "new" && <CheckupLine practised={c.practised} proven={c.proven.size > 0} />}
          <div className="flex flex-col border-b border-white/10">
            <WhyAndHow plan={c.plan} />
            <Fold title="More about your solves">
              {better && <p className="max-w-prose text-lg font-semibold text-white"><Named>{changeText(better, c.level, c.gap)}</Named></p>}
              {c.week && <Week week={c.week} practised={c.practised} said={better} />}
              <div className="flex flex-col">
                {others.length > 0 && (
                  <More label="What else costs you time">
                    <FindingList findings={others} />
                  </More>
                )}
                <LookBack practised={c.practised} progress={c.progress} times={c.times} level={c.level} overMs={over} week={c.week} />
                <EveryPart gap={c.gap} />
              </div>
              <div className="-ml-3 flex flex-wrap items-center gap-y-1">
                <LookTogether weakness={weaknessOf(c.plan)} className={QUIET} />
                <button className={QUIET} onClick={() => openLookahead({ patterns: true })}>
                  See all F2L patterns
                </button>
                <button className={QUIET} onClick={() => openTurns()}>
                  Practise a fingertrick
                </button>
                {c.usable >= MIN_SOLVES && (
                  <button className={QUIET} onClick={() => openTab("checkup")}>
                    Check-up: hands or eyes
                  </button>
                )}
              </div>
            </Fold>
          </div>
        </>
      )}
    </main>
  );
}
