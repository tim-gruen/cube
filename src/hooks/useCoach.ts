/**
 * Everything the Coach page shows, from the stored solves: where you are,
 * the gap, today's plan, the findings, the review. The solves are read in the
 * background (services/coachData) while the page is open; what depends on
 * all of them (the plan) waits until they are.
 */

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { type Finding, findingsOf } from "../logic/coach/findings";
import { type Gap, type GoalChoice, type Progress, gapOf, progressOf } from "../logic/coach/goal";
import { smallOf, subjectsOf } from "../logic/coach/plan";
import { type Practised, type Week, practised, weekOf } from "../logic/coach/review";
import type { CoachRow, StoredPlan } from "../logic/coach/types";
import { practiceKey } from "../logic/practice/howTo";
import { useF2lPatterns } from "./useF2lPatterns";
import { useTurning } from "../services/turning";
import type { Level } from "../logic/insights/levels";
import { coachDataVersion, coachSnapshot, onCoachData, openCoachData, refreshCoachData } from "../services/coachData";
import { checkDay, coachPlanVersion, coachProgressChanged, ensurePlan, goalChoice, levelFor, onCoachPlanChange, storedPlans, todaysPlan } from "../services/coachPlan";

/** Rows until the picture is drawn while the rest is still being read. */
const ENOUGH_TO_SHOW = 50;

export interface CoachView {
  /** Nothing is known yet: draw nothing rather than an empty state that is wrong. */
  loading: boolean;
  /** Reading: solves done, of how many. Null: all read. */
  reading: { done: number; total: number; /** All of them: what is still being looked at. */ rest: "f2l" | "turning" | null } | null;
  level: Level;
  choice: GoalChoice | null;
  progress: Progress;
  times: { at: number; ms: number }[];
  /** Solves the coach can go by, and those it could not read. */
  usable: number;
  unreadable: number;
  /** The solves it goes by, newest first. */
  rows: readonly CoachRow[];
  gap: Gap | null;
  findings: Finding[];
  /** The reason of each block with today's numbers (the plan keeps those it was made with), by practiceKey. */
  whys: ReadonlyMap<string, string>;
  /** What the solver's own solves show, by practiceKey; the rest is only over the goal's typical value. */
  proven: ReadonlySet<string>;
  plan: StoredPlan | null;
  week: Week | null;
  practised: Practised[];
}

export function useCoach(): CoachView {
  useEffect(() => {
    coachProgressChanged();
    const close = openCoachData(() => practised(storedPlans(), []).map((p) => p.since));
    // another tab of the browser saved a solve
    const again = () => refreshCoachData();
    window.addEventListener("storage", again);
    // left open over night: yesterday's plan can't be started any more
    checkDay();
    document.addEventListener("visibilitychange", checkDay);
    window.addEventListener("focus", checkDay);
    return () => {
      document.removeEventListener("visibilitychange", checkDay);
      window.removeEventListener("focus", checkDay);
      window.removeEventListener("storage", again);
      close();
    };
  }, []);
  const dataV = useSyncExternalStore(onCoachData, coachDataVersion, coachDataVersion);
  const planV = useSyncExternalStore(onCoachPlanChange, coachPlanVersion, coachPlanVersion);

  const data = coachSnapshot();
  // the F2L patterns decide with: the plan waits for them as well
  const f2lRead = useF2lPatterns();
  const f2lWhole = !f2lRead.reading;
  // …and the slow sequences
  const turning = useTurning();
  const whole = data.ready && data.done >= data.total && f2lWhole && turning.ready;
  const f2l = f2lWhole ? f2lRead.report : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const progress = useMemo(() => progressOf(data.times), [dataV]);
  const choice = goalChoice();
  const level = levelFor(choice, progress.averageMs);
  const read = useMemo(() => {
    if (!whole && data.rows.length < ENOUGH_TO_SHOW) return { gap: null, findings: [] };
    const gap = gapOf(data.rows, level);
    return { gap, findings: whole && gap ? findingsOf(data.rows, level, f2l, turning.report, data.cases) : [] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataV, level, whole, f2l, turning.report]);
  const review = useMemo(() => {
    if (!whole) return { week: null, practised: [], whys: new Map<string, string>(), proven: new Set<string>() };
    const plans = storedPlans();
    // which parts moved waits until all are read: from half of them the answer would change a second later
    const week = weekOf(data.allRead ? data.all : [], plans, Date.now(), data.times);
    const did = practised(plans, data.all);
    const moved = did.some((p) => p.skill === "lookahead" && !!p.moved);
    const subjects = [...subjectsOf({ ...read, f2l, rows: data.rows, caseRows: data.cases, level, history: plans, moved }), ...smallOf({ ...read, f2l, rows: data.rows, level })];
    const whys = new Map(subjects.map((s) => [practiceKey(s), s.why]));
    return { week, practised: did, whys, proven: new Set(subjects.filter((s) => s.proven).map(practiceKey)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataV, planV, read, whole]);

  useEffect(() => {
    if (whole) ensurePlan(data.rows, progress.averageMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataV, planV, whole]);

  return { loading: !data.ready, reading: whole ? null : { done: data.done, total: data.total, rest: data.ready && data.done >= data.total ? (f2lWhole ? "turning" : "f2l") : null }, level, choice, progress, times: data.times, usable: data.rows.length, rows: data.rows, unreadable: data.unreadable, plan: whole ? todaysPlan() : null, ...read, ...review };
}
