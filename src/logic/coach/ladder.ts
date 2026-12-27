/**
 * Exercises that lead to one another. A weakness may have easier exercises in
 * front of the one that trains it whole; the plan picks the step, nobody has
 * to choose. To add one: give it a SkillId, a draft in coach/plan and an entry
 * in practice/howTo, and put it in front of its skill here. Timed solves,
 * review, focus and questions then treat it as that skill. The lookahead drill
 * is one skill with steps of its own and its own rule (lookahead/steps).
 *
 * Up after it was passed on two days, down when less than half of what was
 * asked is reached; difficulty that follows the learner is the part of this
 * that has evidence (06-coaching-evidence, 1), the numbers are rules of thumb.
 * Who has never practised any of them begins at the first.
 *
 * Pure.
 */

import { isPassed } from "./progress";
import type { SkillId, StoredBlock, StoredPlan } from "./types";

/** Each from the easiest to the skill itself (what findings and the plan name). */
export const LADDERS: readonly (readonly SkillId[])[] = [];

const ladderOf = (skill: SkillId, ladders = LADDERS) => ladders.find((l) => l.includes(skill));
/** The skill a step leads to; any other skill is its own. */
export const familyOf = (skill: SkillId, ladders = LADDERS): SkillId => ladderOf(skill, ladders)?.at(-1) ?? skill;

/** Less than half of the passes asked, for as many tries as were done. */
export const isPoor = (b: Pick<StoredBlock, "passed" | "need" | "done" | "target">) => b.passed < (b.need * b.done) / b.target / 2;
/** Practised seriously: at least half of it, and no test. */
export const isPractice = (b: StoredBlock) => b.startedAt !== null && !b.test && b.done >= b.target / 2;

/** The step to practise next. */
export function stepOf(skill: SkillId, history: readonly StoredPlan[], ladders = LADDERS): SkillId {
  const steps = ladderOf(skill, ladders);
  if (!steps) return skill;
  const past = [...history].sort((a, b) => (a.day < b.day ? 1 : -1)).flatMap((p) => p.blocks.filter((b) => steps.includes(b.skill) && isPractice(b)).reverse().map((b) => ({ day: p.day, b })));
  if (!past.length) return steps[0];
  const now = steps.indexOf(past[0].b.skill);
  // since it was last another step: what was passed before a step down does not count twice
  const other = past.findIndex((x) => x.b.skill !== steps[now]);
  const here = other < 0 ? past : past.slice(0, other);
  const passed = new Set(here.filter((x) => isPassed(x.b)).map((x) => x.day)).size;
  if (passed >= 2) return steps[Math.min(steps.length - 1, now + 1)];
  return isPoor(past[0].b) ? steps[Math.max(0, now - 1)] : steps[now];
}
