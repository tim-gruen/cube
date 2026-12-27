/**
 * The ONE thing to work on now, for every page that names one. There is one
 * ranking (logic/coach/plan `subjectsOf`) and it is asked once a day, for the
 * plan, which services/planAhead makes when the site opens. So the subject is
 * what today's plan is about, whatever the solves since say.
 *
 *   subjectNow()    the plan's drill as something to say (solveFeedback/ranked).
 *                   "nothing": the plan is solves alone, nothing stands out.
 *                   null: there is no plan yet, or too few solves for one.
 *   onSubject(fn)   told when the plan changes
 */

import { drillOf } from "../logic/coach/session";
import type { StoredPlan } from "../logic/coach/types";
import { howOf } from "../logic/practice/howTo";
import { type Ranked, rankedOf } from "../logic/solveFeedback/ranked";
import { onCoachPlanChange, todaysPlan } from "./coachPlan";

export type SubjectNow = Ranked | "nothing" | null;

/** Of a plan with only blocks started by hand: null, the day's own is still to be made. */
export function subjectOf(plan: StoredPlan | null): SubjectNow {
  if (!plan || plan.own) return null;
  const b = drillOf(plan);
  // the first plans only ask for solves and give no reason
  if (!b) return plan.blocks.some((x) => x.why) ? "nothing" : null;
  const how = howOf(b);
  return how && b.part ? rankedOf({ skill: b.skill, part: b.part, why: b.why, how }) : null;
}

let kept: { key: string; now: SubjectNow } | null = null;
/** The same object while the plan is about the same: React compares it. */
export function subjectNow(): SubjectNow {
  const plan = todaysPlan();
  const b = plan && drillOf(plan);
  const key = plan ? `${plan.day}|${!!plan.own}|${b?.id}|${plan.blocks.map((x) => x.why).join("|")}` : "";
  if (kept?.key !== key) kept = { key, now: subjectOf(plan) };
  return kept.now;
}
export const onSubject = onCoachPlanChange;
