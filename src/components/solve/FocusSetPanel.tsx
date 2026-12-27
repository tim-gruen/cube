/**
 * FocusSetPanel — the session's one next step: start a focus set, see how
 * the running one goes, or read how it ended (logic/focusSet).
 *
 * There is one coach: today's plan, worked out in the background when the site
 * opens (services/planAhead). A timer block runs as a set (services/focusSet),
 * ten normal solves are just counted, and the end of either leads back to the
 * plan. Whoever comes to solve is offered today's session once a day: it is
 * gone with the next solve or "Not today", and then only the sets are left, on
 * request. Sets of our own choice are offered to whoever has too few solves
 * for a plan.
 *
 * After a dozen solves, or when the page is opened on another day, the
 * session's summary stands above the step (services/solveFeedback), and the
 * goal offered is the one that trains what it names: the coach's subject
 * (services/coachSubject), the same here and on the Coach page. Where no set does (a
 * weak F2L case, a slot), its own exercise is offered instead.
 *
 * The goal offered first is the one with the most to win for this user now
 * (rankGoals: the Session focus lever if it has a goal, else the wait
 * furthest over its target), with the number it is based on. The others sit
 * behind "Another goal".
 *
 * A dot for each solve: full for passed, an empty ring for missed, small for
 * still to do, so the shapes say it without the colour.
 */

import { memo, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useFocusSet } from "../../hooks/useFocusSet";
import { backfillPending, useInsightsVersion } from "../../hooks/useSolveInsights";
import { useGoalLevel } from "../../hooks/useGoalLevel";
import { useTrends } from "../../hooks/useTrends";
import { isDone } from "../../logic/coach/progress";
import { drillOf, isWarmUp } from "../../logic/coach/session";
import { exerciseName } from "../../logic/coach/names";
import { type StoredBlock, type StoredPlan, isSlowSet, isSolves } from "../../logic/coach/types";
import { type FocusSet, judged, markText, rankGoals, room, SET_SIZE, summarise } from "../../logic/focusSet/focusSet";
import { type FocusGoal, GOALS, goalById, MEASURES } from "../../logic/focusSet/goals";
import { nextWords, progressWords, startLabel, summaryWords } from "../../logic/focusSet/words";
import { pickFocus } from "../../logic/insights/trends";
import { recentFacts, start, stop } from "../../services/focusSet";
import { changePlan, coachPlanVersion, justFinished, onCoachPlanChange, planPending, stepAway, todaysPlan } from "../../services/coachPlan";
import { onSubject, subjectNow } from "../../services/coachSubject";
import { f2lPatternsRead, onF2lPatterns, openF2lPatterns, refreshF2lPatterns } from "../../services/f2lPatterns";
import { noteOpened, onSessionSummary, saidTrains, sessionSummary, standsOutFrom, type Trains } from "../../services/solveFeedback";
import { nextUp, startSession, useCalm } from "../../services/session";
import { openTab } from "../../services/tabNav";
import { skillOf } from "../../logic/practice/howTo";
import { PracticeButton } from "../practice/HowTo";
import { Named } from "../practice/Named";

// what matters most is for the coach's ranking to say (services/coachSubject)
standsOutFrom(subjectNow);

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
  const giveUp = () => {
    // the solves after it are not the block's either
    if (set.block) stepAway();
    stop();
  };
  return (
    <section aria-label="Focus set" data-now="step" className="flex flex-col items-start gap-3">
      <p className="text-[22px] font-semibold text-white"><Named>{set.title}</Named></p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Dots set={set} />
        <span className="text-[18px] text-gray-300 tabular-nums">{progressWords(set)}</span>
        <button onClick={giveUp} className={QUIET}>
          Stop
        </button>
      </div>
      {/* after a miss what to do stands with the solve, and it may be something else */}
      {judged(set).at(-1)?.pass !== false && <p className="max-w-prose text-[18px] text-gray-300"><Named>{set.cue}</Named></p>}
    </section>
  );
}

function BackToPlan() {
  const go = () => {
    stop(); // an ended set has been read
    openTab("coach");
  };
  return (
    <button onClick={go} className={PRIMARY}>
      Back to the plan
    </button>
  );
}

function Ended({ set }: { set: FocusSet }) {
  const level = useGoalLevel();
  const x = summarise(set);
  const goal = goalById(set.goal);
  return (
    <section aria-label="Focus set finished" data-now="step" className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <p className="text-[22px] font-semibold text-white">{summaryWords(set, !!set.block && !!todaysPlan()?.blocks.some((b) => b.id === set.block!.id && isSlowSet(b)))}</p>
        <Dots set={set} />
      </div>
      {nextWords(set) && <p className="text-[18px] text-gray-300"><Named>{nextWords(set)}</Named></p>}
      {set.block ? (
        <BackToPlan />
      ) : (
        <div className="flex flex-wrap items-center gap-x-4">
          {goal && (
            <button onClick={() => start({ goal, solves: set.size, mark: x.nextMark, level })} className={PRIMARY}>
              Start {set.size} more solves
            </button>
          )}
          <button onClick={stop} className={QUIET}>
            Done with sets
          </button>
        </div>
      )}
    </section>
  );
}

/** What the offer is based on: "Your longest wait before a pair is usually 1.1 s." */
function because(goal: FocusGoal, usual: number | null): string {
  if (usual === null) return "";
  const name = MEASURES[goal.measure].name;
  return `Your ${name[0].toLowerCase()}${name.slice(1)} is usually ${markText(usual)}.`;
}

/** The goals to choose from are shown: they take the place of the summary above. */
interface Goals {
  open: boolean;
  setOpen: (open: boolean) => void;
}

/** `trains`: what trains what was said last; `quiet`: a summary stands above, so the offer gives no reason of its own. `closed`: nothing is offered, the goals are there on request. */
function Offer({ trains, quiet, closed = false, open, setOpen }: { trains: Trains; quiet: boolean; closed?: boolean } & Goals) {
  const about = trains.goal;
  // no set trains it: its own exercise is the step, the sets are the other goals
  const drill = !closed && !about && trains.how && skillOf(trains.how) ? trains.how : null;
  const v = useInsightsVersion();
  const level = useGoalLevel();
  const { trends } = useTrends({ population: null });
  const { goals, usual } = useMemo(() => {
    const recent = recentFacts();
    const ranked = rankGoals(GOALS, level, recent, pickFocus(trends)?.id ?? null);
    const goals = [...ranked.filter((g) => g.id === about), ...ranked.filter((g) => g.id !== about)];
    const over = room(goals[0], level, recent);
    return { goals, usual: over === null ? null : over + goals[0].target(level) };
    // `v`: the facts are read from their store
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, level, trends, about]);
  const [first, ...others] = goals;
  const rest = drill || closed ? goals : others;
  return (
    <section aria-label="Focus set" data-now="step" className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {!closed &&
          (drill ? (
            <PracticeButton how={drill} why={trains.why} className={PRIMARY} />
          ) : (
            <button onClick={() => start({ goal: first, level })} className={PRIMARY}>
              {startLabel(first, SET_SIZE)}
            </button>
          ))}
        <button onClick={() => setOpen(!open)} aria-expanded={open} className={QUIET}>
          {closed ? "Solve with a goal" : "Another goal"}
        </button>
      </div>
      {usual !== null && !open && !quiet && !drill && !closed && <p className="text-[15px] text-gray-400">{because(first, usual)}</p>}
      {open && (
        <ul data-now="goals" className="flex flex-col items-start">
          {rest.map((g) => (
            <li key={g.id}>
              <button onClick={() => start({ goal: g, level })} className="min-h-10 text-left text-[18px] text-gray-200 hover:text-white hover:underline">
                {startLabel(g, SET_SIZE)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const latest = (bs: StoredBlock[]) => [...bs].sort((a, b) => b.startedAt! - a.startedAt!)[0] as StoredBlock | undefined;
/** Normal solves: no set of their own (logic/focusSet blockSet). */
const isPlain = (b: StoredBlock | undefined) => b?.spec.type === "solves" && goalById(b.spec.mark) === null;
/** They may have a time to stay under. */
const timed = (b: StoredBlock) => b.spec.type === "solves" && b.spec.mark === "time";

/** Said once a day, in one line. `lastSolveAt`: a solve after it is an answer too. */
function SessionOffer({ plan, next, lastSolveAt }: { plan: StoredPlan; next: StoredBlock; lastSolveAt: number }) {
  const [failed, setFailed] = useState(false);
  const [since] = useState(() => Date.now());
  const pass = () =>
    changePlan((p) => {
      p.offered = true;
    });
  useEffect(() => {
    if (lastSolveAt > since) pass();
  }, [lastSolveAt, since]);
  const begun = plan.blocks.some((b) => b.startedAt !== null);
  const drill = drillOf(plan) ?? next;
  const then = !isSolves(drill.skill) && plan.blocks.some((b) => isSolves(b.skill)) ? ", then solves with one task" : "";
  return (
    <section aria-label="Today's session" data-now="step" className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <p className="text-[18px] text-gray-300">
        {failed ? "That could not be opened. Try once more, or open it on the Coach page." : begun ? `Today's session is open. Next: ${exerciseName(next)}.` : `Today's session, ${plan.minutes} minutes: ${exerciseName(drill)}${then}.`}
      </p>
      <div className="flex flex-wrap items-center gap-x-3">
        <button onClick={() => startSession().catch(() => setFailed(true))} className="min-h-12 rounded-xl bg-white/[0.08] px-5 text-[18px] font-semibold text-gray-100 hover:bg-white/[0.14]">
          {begun ? "Go on with it" : "Start it"}
        </button>
        <button onClick={pass} className={QUIET}>
          Not today
        </button>
      </div>
    </section>
  );
}

/** What the plan has for this page now; null: nothing. */
function planStep(plan: StoredPlan | null, cube: boolean, trains: Trains, lastSolveAt: number, goals: Goals) {
  if (!plan) return null;
  const last = latest(plan.blocks.filter((b) => b.startedAt !== null));
  if (last && isPlain(last) && justFinished(last))
    return (
      <section aria-label="Today's plan" data-now="step" className="flex flex-col items-start gap-3">
        <p className="text-[22px] font-semibold text-white">{last.title} done.</p>
        {timed(last) && (
          <p className="text-[18px] text-gray-300 tabular-nums">
            {last.goal}. You had {last.passed}.
          </p>
        )}
        <BackToPlan />
      </section>
    );
  const running = latest(plan.blocks.filter((b) => b.startedAt !== null && !isDone(b)));
  // getting warm: how many are left, and nothing to think of or to beat
  if (running && isWarmUp(running))
    return (
      <section aria-label="Warm up" data-now="step" className="flex flex-col gap-1">
        <p className="text-[28px] font-semibold leading-tight text-white sm:text-[40px]">Loose and easy.</p>
        <p className="text-[22px] text-gray-300 tabular-nums">{running.target - running.done} to go</p>
      </section>
    );
  if (running && isPlain(running))
    return (
      <section aria-label="Today's plan" data-now="step" className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <p className="text-[22px] font-semibold text-white">{running.title}</p>
        <span className="text-[18px] text-gray-300 tabular-nums">
          {running.done === 0
            ? `${running.target} solves to go`
            : `${timed(running) ? `${running.passed} of ${running.done} passed` : `${running.done} done`}, ${running.target - running.done} to go`}
        </span>
        {timed(running) && <span className="text-[15px] text-gray-400">{running.goal}.</span>}
        {running.why && <p className="w-full max-w-prose text-[18px] text-gray-300">{running.why}</p>}
      </section>
    );
  // before there is anything to go by the plan only asks for solves: any will do
  const starter = plan.blocks.length === 1 && isPlain(plan.blocks[0]) && !timed(plan.blocks[0]);
  if (!cube || starter) return null;
  const next = nextUp(plan);
  if (next && !plan.offered && plan.session?.endedAt === undefined) return <SessionOffer plan={plan} next={next} lastSolveAt={lastSolveAt} />;
  return <Offer trains={trains} quiet closed {...goals} />;
}

/** `cube`: one is connected. Sets and most blocks are judged by the turns, so nothing is offered without; what is under way stays visible. `lastSolveAt`: end of the newest solve of the session on show. */
export const FocusSetPanel = memo(function FocusSetPanel({ cube, lastSolveAt }: { cube: boolean; lastSolveAt: number }) {
  const set = useFocusSet();
  useSyncExternalStore(onCoachPlanChange, coachPlanVersion, coachPlanVersion);
  // "just finished" depends on the solves
  const v = useInsightsVersion();
  const calm = useCalm();
  const summary = useSyncExternalStore(onSessionSummary, sessionSummary, sessionSummary);
  const trains = useSyncExternalStore(onSessionSummary, saidTrains, saidTrains);
  const [open, setOpen] = useState(false);
  const goals = { open, setOpen };
  const f2lRead = useSyncExternalStore(onF2lPatterns, f2lPatternsRead);
  useSyncExternalStore(onSubject, subjectNow, subjectNow);
  useEffect(() => openF2lPatterns(), []);
  // a solve more, once the older ones are read
  useEffect(() => {
    if (backfillPending() === 0) refreshF2lPatterns();
  }, [v]);
  useEffect(() => {
    if (f2lRead && backfillPending() === 0) noteOpened();
  }, [v, f2lRead]);
  if (set) return set.endedAt === null ? <Running set={set} /> : <Ended set={set} />;
  const step = planStep(todaysPlan(), cube, trains, lastSolveAt, goals) ?? (cube && !planPending() ? <Offer trains={trains} quiet={summary !== null} {...goals} /> : null);
  // no averages while getting warm, nor with solves that are slow on purpose
  if (!summary || calm || open) return step;
  return (
    <div className="flex flex-col items-start gap-5">
      <section aria-label="Your last solves" data-now="summary" className="max-w-[60rem]">
        <p className="text-[18px] leading-snug text-gray-300 tabular-nums"><Named>{summary.lead}</Named></p>
        {summary.what && <p className="mt-1 text-[22px] leading-snug font-semibold text-pretty text-white tabular-nums"><Named>{summary.what}</Named></p>}
        {summary.next && <p className="mt-1 text-[18px] leading-snug text-pretty text-gray-300 tabular-nums"><Named>{summary.next}</Named></p>}
      </section>
      {step}
    </div>
  );
});
