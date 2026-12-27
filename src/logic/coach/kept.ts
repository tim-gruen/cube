/**
 * Whether it stays. How well something goes at the end of practice says little
 * about what is left a week later, so a passed skill is not called learned: it
 * is tested once, at least TEST_AFTER days after its last practice, before
 * anything is drilled that day, with the mark it was passed at. Then it is
 * KEPT, or it comes back into the plan with that mark.
 *
 * That the two differ is well documented (06-coaching-evidence, 3). Seven days
 * and five tries are ours: with five tries somebody at 7 in 10 passes 5 of 6
 * tests, somebody at 3 in 10 one of 6 (kept.test.ts).
 *
 * A case that is being learned comes back by days of its own (coach/lessons).
 *
 * Pure.
 */

import { isPassed } from "./progress";
import { isPractice } from "./ladder";
import { type SkillId, type StoredBlock, type StoredPlan, isSolves } from "./types";

export const TEST_AFTER = 7;
export const TEST = { tries: 5, need: 3 };
/** "in 9 of 15", "in 6 of the 10 fast ones": how a goal ends. */
export const IN_OF = /in \d+ of (the )?\d+( fast ones)?/;
/** Practised longer ago than this: nobody expects it to be there. */
const TOO_OLD = 60;
/** A failed test brings it back within these days. */
const BACK_DAYS = 14;
const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

interface Past {
  practice: { day: string; b: StoredBlock };
  /** The first test after it. */
  test: { day: string; b: StoredBlock } | null;
}
/** Each skill's last practice, and the test since. */
export function pastOf(history: readonly StoredPlan[], day: string): Map<SkillId, Past> {
  const out = new Map<SkillId, Past>();
  for (const p of [...history].filter((x) => x.day < day).sort((a, b) => (a.day < b.day ? -1 : 1)))
    for (const b of p.blocks) {
      if (isSolves(b.skill)) continue;
      const was = out.get(b.skill);
      if (isPractice(b)) out.set(b.skill, { practice: { day: p.day, b }, test: null });
      else if (b.test && b.done >= b.target && was && !was.test) was.test = { day: p.day, b };
    }
  return out;
}

/** The test for today; null: none is due. The one waiting longest comes first. */
export function testFor(history: readonly StoredPlan[], day: string, not: readonly SkillId[]): StoredBlock | null {
  const due = [...pastOf(history, day)]
    .map(([skill, x]) => ({ skill, x, days: daysBetween(x.practice.day, day) }))
    .filter(({ skill, x, days }) => !x.test && isPassed(x.practice.b) && days >= TEST_AFTER && days <= TOO_OLD && !not.includes(skill) && x.practice.b.spec.type !== "solves" && !skill.startsWith("learn:"))
    .sort((a, b) => b.days - a.days)[0];
  if (!due) return null;
  const { part, title, goal, spec, how, skill } = due.x.practice.b;
  // five in a row, none of them slowly
  const { parts: _, alternate: _a, first: _f, ...plain } = spec as typeof spec & { parts?: true; alternate?: true; first?: number };
  const once = "alternate" in spec && spec.alternate;
  return {
    id: `${day}-test-${skill}`,
    skill,
    part,
    title: once ? `${TEST.tries} times ${title.split(",")[0]}` : title.replace(/^\d+/, String(TEST.tries)),
    why: `A test: ${due.days} days without it. Do it as you do it now.`,
    ...(how && { how }),
    goal: goal.replace(IN_OF, `in ${TEST.need} of ${TEST.tries}`),
    target: TEST.tries,
    need: TEST.need,
    minutes: 2,
    spec: plain,
    test: true,
    startedAt: null,
    done: 0,
    passed: 0,
  };
}

/** Skills that did not pass their test and were not practised since, with the days that had passed. */
export function lostSkills(history: readonly StoredPlan[], day: string): Map<SkillId, number> {
  const out = new Map<SkillId, number>();
  for (const [skill, { practice, test }] of pastOf(history, day)) if (test && !isPassed(test.b) && daysBetween(test.day, day) <= BACK_DAYS) out.set(skill, daysBetween(practice.day, test.day));
  return out;
}
