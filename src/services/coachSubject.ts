/**
 * The ONE thing to work on now, for every page that names one. There is one
 * ranking, logic/coach/plan `subjectsOf`, and this is where it is asked:
 *
 *   subjectNow()          today's plan has a focus: that, whatever the
 *                         solves since say. No plan yet: what the plan would
 *                         begin with. "nothing": looked, and nothing stands
 *                         out. null: not known yet, or too few solves.
 *   onSubject(fn)         told when it is another one
 *   refreshSubject()      a solve more
 *   openSubject()         a page wants it: the solves are read in slices
 *                         (coachData, f2lPatterns) and it is worked out once
 *                         they are, never while a solve runs (pauseSubject).
 *                         Returns the end of it.
 *
 * It costs up to 0.2 s, so it is worked out after a moment of rest and kept.
 */

import { findingsOf } from "../logic/coach/findings";
import { gapOf, progressOf } from "../logic/coach/goal";
import { subjectsOf } from "../logic/coach/plan";
import { isSolves } from "../logic/coach/types";
import { howOf } from "../logic/practice/howTo";
import { type Ranked, rankedOf } from "../logic/solveFeedback/ranked";
import { coachSnapshot, onCoachData, openCoachData, pauseCoachData, refreshCoachData } from "./coachData";
import { goalChoice, levelFor, onCoachPlanChange, todaysPlan } from "./coachPlan";
import { f2lReport, onF2lPatterns, openF2lPatterns, refreshF2lPatterns } from "./f2lPatterns";

/** Changes come in a row (a solve, its F2L, a count): one answer for all of them. */
const REST_MS = 600;

type Now = Ranked | "nothing" | null;
let found: Now = null;
let users = 0;
let paused = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
export function onSubject(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function workOut(): Now {
  const data = coachSnapshot();
  const f2l = f2lReport();
  if (!data.ready || data.done < data.total || !f2l) return null;
  const level = levelFor(goalChoice(), progressOf(data.times).averageMs);
  const gap = gapOf(data.rows, level);
  if (!gap) return null;
  const first = subjectsOf({ gap, findings: findingsOf(data.rows, level, f2l), f2l, rows: data.rows, level })[0];
  return (first?.proven && rankedOf(first)) || "nothing";
}
function again(): void {
  if (timer || !users || paused) return;
  timer = setTimeout(() => {
    timer = null;
    if (!users || paused || planned()) return;
    const next = workOut();
    // half read again after a solve: what was known holds until there is a new answer
    if (next === null || JSON.stringify(next) === JSON.stringify(found)) return;
    found = next;
    listeners.forEach((fn) => fn());
  }, REST_MS);
}

let kept: { key: string; ranked: Now } | null = null;
/** The focus of today's plan; null: there is no plan, or only blocks started by hand. */
function planned(): Now {
  const plan = todaysPlan();
  if (!plan || plan.own) return null;
  const b = plan.blocks.find((x) => !isSolves(x.skill));
  if (!b) return null;
  const how = howOf(b);
  const key = `${b.id}|${b.why}`;
  if (kept?.key !== key) kept = { key, ranked: how && b.part ? rankedOf({ skill: b.skill, part: b.part, why: b.why, how }) : null };
  return kept.ranked;
}
export const subjectNow = (): Now => planned() ?? found;

export function openSubject(): () => void {
  users++;
  const ends = [openCoachData(), openF2lPatterns(), onCoachData(again), onF2lPatterns(again), onCoachPlanChange(() => (listeners.forEach((fn) => fn()), again()))];
  again();
  return () => {
    users--;
    ends.forEach((end) => end());
  };
}
/** A solve more, a deletion: look again. */
export function refreshSubject(): void {
  refreshCoachData();
  refreshF2lPatterns();
}
/** A solve is running: nothing is read or worked out. */
export function pauseSubject(on: boolean): void {
  paused = on;
  pauseCoachData(on);
  if (!on) again();
}
