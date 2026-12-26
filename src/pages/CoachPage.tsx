/**
 * Coach: what to do today to get faster, from all your solves.
 *
 * One question first: what do I do now? So the first screen is your average
 * as a line against the goal, one sentence saying where the time goes, a
 * short plan and one button. The engine (logic/coach) knows much more; it
 * waits below, or opens on request.
 *
 * Thin: hooks/useCoach works it out, services/coachPlan keeps the plan.
 */

import { EveryPart, GoalLine } from "../components/coach/GoalLine";
import { Findings } from "../components/coach/Findings";
import { Review } from "../components/coach/Review";
import { Today } from "../components/coach/Today";
import { useCoach } from "../hooks/useCoach";
import { type Gap, type GoalChoice, MIN_GAP } from "../logic/coach/goal";
import { HABIT_WINDOW } from "../logic/coach/findings";
import { LEVELS } from "../logic/insights/levels";
import { setGoal } from "../services/coachPlan";

const s1 = (ms: number) => (ms / 1000).toFixed(1);
const STAGE = { cross: "the cross", f2l: "F2L", oll: "the OLL", pll: "the PLL" };

/** Where the time goes, in one sentence. */
function whereText(gap: Gap): string {
  if (gap.overMs <= 0) return "You are at your goal. Pick the next one when you are ready.";
  const worst = [...gap.stages].sort((a, b) => b.overMs - a.overMs)[0];
  const share = worst.overMs > gap.overMs / 2 ? "Most of that is" : "The largest share of that is";
  if (worst.id === "f2l") {
    // what it is made of; which of them to train first, the plan says
    const why = [
      { ms: gap.f2l.pausesMs, t: "of waiting" },
      { ms: gap.f2l.movesMs, t: "of extra moves" },
      { ms: gap.f2l.speedMs, t: "of slower turning" },
    ]
      .filter((x) => x.ms >= 250)
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 2);
    return `${share} in F2L${why.length ? `: ${why.map((x) => `${s1(x.ms)} s ${x.t}`).join(" and ")}` : `, ${s1(worst.overMs)} s`}.`;
  }
  return `${share} in ${STAGE[worst.id]}: you take ${s1(worst.nowMs)} s, sub-${gap.level} takes ${s1(worst.goalMs)} s.`;
}

export default function CoachPage() {
  const c = useCoach();
  if (c.loading) return <main className="min-h-[60vh]" aria-busy="true" />;
  const avg = c.gap?.averageMs ?? c.progress.averageMs;
  const n = c.progress.solves;
  const missing = Math.max(0, MIN_GAP - n);
  const title =
    c.gap && avg !== null
      ? avg > c.level * 1000
        ? `You average ${s1(avg)} s, ${s1(avg - c.level * 1000)} s from sub-${c.level}`
        : `You average ${s1(avg)} s, under ${c.level}`
      : c.reading
        ? "Reading your solves"
        : `Solve ${missing} more and the coach can start`;

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-12 px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h1 className="max-w-xl text-[28px] font-semibold leading-tight text-white">{title}</h1>
          <label className="flex min-h-10 items-center gap-2 text-[15px] text-gray-400">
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
        </div>
        {c.gap ? (
          <>
            <GoalLine gap={c.gap} />
            <p className="max-w-prose text-lg text-gray-200">{whereText(c.gap)}</p>
          </>
        ) : (
          !c.reading && (
            <p className="max-w-prose text-lg text-gray-300">
              {n === 0 ? "Time your solves with the cube connected. " : `${n} ${n === 1 ? "solve" : "solves"} so far${avg !== null ? `, ${s1(avg)} s on average` : ""}. `}
              From {MIN_GAP} solves on you see here where your time goes and what to practise.
            </p>
          )
        )}
      </div>

      {c.plan ? (
        <Today plan={c.plan} />
      ) : (
        c.reading && (
          <p role="status" className="text-lg tabular-nums text-gray-300">
            {c.reading.done} of {c.reading.total} solves read. Today's plan comes next.
          </p>
        )
      )}
      {c.gap && !c.reading && (
        <>
          <Findings findings={c.findings} plan={c.plan} solves={Math.min(HABIT_WINDOW, n)} />
          {c.week && <Review week={c.week} practised={c.practised} progress={c.progress} times={c.times} level={c.level} />}
          <EveryPart gap={c.gap} />
        </>
      )}
    </main>
  );
}
