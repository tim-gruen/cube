/** What the check-up says, in the words on the page. Pure. */

import { caseText } from "../practice/howTo";
import type { Checkup, Skill } from "./types";
import { type Changed, SLOW_LOOK_MS, largestSeeing, over } from "./verdict";

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export const SKILL_LABEL: Record<Skill, string> = { hands: "Turning", plan: "Planning", pairs: "Finding pairs", last: "Seeing the last layer" };

export function headline(c: Checkup): string {
  switch (c.limit) {
    case "hands":
      return "Your hands are the limit, not your eyes";
    case "pairs":
      return "Finding the pairs is the limit, not your hands";
    case "plan":
      return "Planning is the limit, not your hands";
    case "last":
      return "Seeing the last layer is the limit, not your hands";
    case "eyes":
      return "Your eyes are the limit, not your hands";
    case "none":
      return `Hands and eyes are good for sub-${c.level}`;
    default:
      return "Hand or eye: not clear yet";
  }
}

const against = (ms: number, level: number) => (Math.abs(ms) < 50 ? `just what sub-${level} allows` : `${s1(Math.abs(ms))} ${ms > 0 ? "more" : "less"} than sub-${level} allows`);

/** The numbers it rests on. */
export function because(c: Checkup): string {
  const { facts, skills } = c;
  switch (c.limit) {
    case "hands":
      return `With nothing left to find, your hands need ${s1(skills.hands.ms)} for a solve. Sub-${c.level} leaves them ${s1(skills.hands.goalMs)}.`;
    case "pairs":
      return `Your hands can do an F2L in ${s1(facts.f2l.knownMs)}. In solves it takes ${s1(facts.f2l.inSolvesMs)}. The rest is finding pieces.`;
    case "plan":
      return facts.cross.knownMs === null
        ? `Only ${facts.cross.clean} of ${facts.cross.of} crosses went in with closed eyes, with all the time to plan. In solves, the cross and the start of the first pair take ${s1(facts.cross.inSolvesMs)}.`
        : `Your hands can do a cross in ${s1(facts.cross.knownMs)}. In solves, the cross and the start of the first pair take ${s1(facts.cross.inSolvesMs)}. The rest is planning.`;
    case "last":
      return `You turn an OLL and a PLL in ${s1(facts.last.turnMs)}. Seeing which ones they are takes another ${s1(facts.last.seeMs)}.`;
    case "none":
      return "What is left is putting it together, solve after solve.";
    default: {
      const seeing = over(skills.plan) + over(skills.pairs) + over(skills.last);
      const text = `Turning takes you ${against(over(skills.hands), c.level)}, planning and seeing ${against(seeing, c.level)}.`;
      return c.limit === "eyes"
        ? `${text} Which part of seeing is not clear yet. ${SKILL_LABEL[largestSeeing(skills)]} costs most so far.`
        : `${text} That is too close to call after one check-up.`;
    }
  }
}

/** One more sentence where the test knows why; null: it does not. */
export function reason(c: Checkup): string | null {
  const { cross, last } = c.facts;
  if (c.limit === "last" && last.lookMs !== null)
    return last.lookMs >= SLOW_LOOK_MS
      ? `On the screen, too, a new case took you ${s1(last.lookMs)} longer to begin than a known one. You do not know them by sight yet.`
      : `On the screen you knew a new case within ${s1(Math.max(100, last.lookMs))}. In solves, look for it while the pair or the OLL before it ends.`;
  if (c.limit === "plan" && cross.knownMs !== null) return `${cross.clean} of ${cross.of} crosses went in without a stop, with closed eyes.`;
  if (c.limit === "hands" && c.how?.name) {
    const name = caseText(c.how.kind, c.how.name);
    return `${name[0].toUpperCase()}${name.slice(1)} costs you most, for how often it comes up.`;
  }
  return null;
}

/** `on`: the date of the one before ("5 December"). */
export function changeText({ skill, fromMs, toMs, way, seenFromMs }: Changed, on: string): string {
  const both = `${SKILL_LABEL[skill]}: ${s1(toMs)} now, ${s1(fromMs)} on ${on}.`;
  if (way === "better") return `${both} Better by more than chance, with cases you had not practised.`;
  if (way === "worse") return `${both} Slower by more than chance.`;
  return `${both} That may be chance: only a change of ${s1(Math.ceil(seenFromMs / 100) * 100)} or more can be seen.`;
}
