/**
 * Coach: what to do today to get faster, from all your solves.
 *
 * Whoever opens it every evening has one question: what do I do now? So the
 * session comes first, with its reason and one button, and nothing has to be
 * read before it. Below, one row each for progress, patterns, fingertricks and
 * the check-up: the answer in a line, the rest on request.
 *
 * Thin: hooks/useCoach works it out, services/coachPlan keeps the plan.
 */

import { CheckupLine } from "../components/checkup/CheckupLine";
import { EveryPart, GoalLine } from "../components/coach/GoalLine";
import { FindingList, besides } from "../components/coach/Findings";
import { LookBack, Week } from "../components/coach/Review";
import { RotationQuestion } from "../components/coach/RotationQuestion";
import { Today } from "../components/coach/Today";
import { LookTogether } from "../components/example/Look";
import { Turning, isTurning } from "../components/turning/Turning";
import { useCoach } from "../hooks/useCoach";
import { MIN_SOLVES } from "../logic/checkup/measure";
import { type Gap, type GoalChoice, MIN_GAP } from "../logic/coach/goal";
import { bestChange, changeText } from "../logic/coach/review";
import { drillOf } from "../logic/coach/session";
import type { StoredPlan } from "../logic/coach/types";
import { LEVELS } from "../logic/insights/levels";
import { setGoal } from "../services/coachPlan";
import { openLookahead } from "../services/lookahead";
import { Fold, QUIET } from "../components/coach/parts";
import { PRACTICE_BUTTON } from "../components/practice/HowTo";
import { howOf } from "../logic/practice/howTo";

const s1 = (ms: number) => (ms / 1000).toFixed(1);
const STAGE = { cross: "the cross", f2l: "F2L", oll: "the OLL", pll: "the PLL" };

/** The one cause, as the plan has it: what is trained today is the reason named here, or none is. */
function cause(plan: StoredPlan | null): string {
  const b = plan && drillOf(plan);
  if (b?.part === "f2l_wait") return ": you stop too often";
  if (b?.part !== "f2l_turn") return "";
  return b.skill === "slots:moves" ? ": it takes too many turns" : b.skill === "slots:all" ? ": you turn slowly" : "";
}
/** Where the time goes, in one sentence. The seconds stand under the line; more of them here would ask to be added up. */
function whereText(gap: Gap, plan: StoredPlan | null): string {
  if (gap.overMs <= 0) return "You are at your goal. Pick the next one when you are ready.";
  // two stages with the same weakness: neither has to be the longest, together they are what the plan is about
  const seeing = gap.parts.filter((p) => p.id === "oll_recog" || p.id === "pll_recog");
  if (plan && /^(recog:|ll-flow)/.test(drillOf(plan)?.skill ?? "") && seeing.every((p) => p.overMs >= 100)) return `${s1(seeing.reduce((n, p) => n + p.overMs, 0))} s of that is seeing which OLL and which PLL you have.`;
  const worst = [...gap.stages].sort((a, b) => b.overMs - a.overMs)[0];
  const share = worst.overMs > gap.overMs / 2 ? "Most of it is" : "The largest part of it is";
  return `${share} ${STAGE[worst.id]}${worst.id === "f2l" ? cause(plan) : ""}.`;
}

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
        ? `You average ${s1(avg)} s, ${s1(over)} s from sub-${c.level}`
        : avg > c.level * 1000 ? `You average ${s1(avg)} s, almost sub-${c.level}` : `You average ${s1(avg)} s, under ${c.level}`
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
  const others = besides(c.findings.filter((f) => !isTurning(f)), c.plan, c.whys);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-6 sm:gap-12 sm:px-6 sm:py-10">
      {!c.gap && (
        <div className="flex flex-col gap-4">
          <h1 className="max-w-xl text-[28px] font-semibold leading-tight text-white">{title}</h1>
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
        <Today plan={c.plan} whys={c.whys} />
      ) : (
        c.reading && (
          <p role="status" className="text-lg tabular-nums text-gray-300">
            {c.reading.rest === "f2l" ? "Comparing your F2Ls." : c.reading.rest === "turning" ? "Looking at how you turn." : `${c.reading.done} of ${c.reading.total} solves read.`} Today's plan comes next.
          </p>
        )
      )}
      {c.gap && !c.reading && <RotationQuestion />}
      {c.gap && !c.reading && (
        <div className="flex flex-col border-b border-white/10">
          <Fold title="Your progress" line={title}>
            <GoalLine gap={c.gap} />
            <p className="max-w-prose text-lg text-gray-200">
              {better && <span className="font-semibold text-white">{changeText(better, c.level, c.gap)} </span>}
              {whereText(c.gap, c.plan)}
            </p>
            {c.week && <Week week={c.week} practised={c.practised} said={better} />}
            <div className="flex flex-col">
              <LookBack practised={c.practised} progress={c.progress} times={c.times} level={c.level} overMs={over} week={c.week} />
              <EveryPart gap={c.gap} />
            </div>
            {goal}
          </Fold>
          <Fold title="Your patterns" line={others[0]?.title ?? ""}>
            {others.length > 0 && <FindingList findings={others} />}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <button className={PRACTICE_BUTTON} onClick={() => openLookahead({ patterns: true })}>
                See all F2L patterns
              </button>
              <LookTogether weakness={weaknessOf(c.plan)} className={QUIET} />
            </div>
          </Fold>
          <Turning findings={c.findings.filter(isTurning)} />
          {c.usable >= MIN_SOLVES && <CheckupLine />}
        </div>
      )}
    </main>
  );
}
