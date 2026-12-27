/** What the check-up says, in the words on the page. Pure. */

import { caseText } from "../practice/howTo";
import { MIN_SOLVES, lookSays } from "./measure";
import type { Checkup, Skill } from "./types";
import { type Changed, largestSeeing, over } from "./verdict";

const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export const SKILL_LABEL: Record<Skill, string> = { hands: "Turning", plan: "Planning", pairs: "Finding pairs", last: "Seeing the last layer" };

/** So far over the goal, it is no small thing either: "not your hands" would be too much. */
const ALSO_MS = 500;

export function headline(c: Checkup): string {
  const { hands, plan, pairs, last } = c.skills;
  const both = c.limit === "hands" ? over(plan) + over(pairs) + over(last) >= ALSO_MS : over(hands) >= ALSO_MS;
  if (both)
    switch (c.limit) {
      case "hands":
        return "Your hands hold you back more than your eyes";
      case "pairs":
        return "Finding the pairs holds you back more than your hands";
      case "plan":
        return "Planning holds you back more than your hands";
      case "last":
        return "Seeing the last layer holds you back more than your hands";
      case "eyes":
        return "Your eyes hold you back more than your hands";
    }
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

/** Faster by so much in the last two times: worth a sentence. */
const LEARNING_MS = 150;

const more = (ms: number) => (Math.abs(ms) < 50 ? null : `${s1(Math.abs(ms))} ${ms > 0 ? "more" : "less"}`);

/** The numbers it rests on. */
export function because(c: Checkup): string {
  const { facts, skills } = c;
  const moreTurns = Math.round(facts.f2l.inSolvesTurns) - Math.round(facts.f2l.turns);
  switch (c.limit) {
    case "hands":
      return `With nothing left to find, your hands need ${s1(skills.hands.ms)} for a solve. Sub-${c.level} leaves them ${s1(skills.hands.goalMs)}.`;
    case "pairs":
      return `Your hands can do an F2L in ${s1(facts.f2l.knownMs)}. In solves it takes ${s1(facts.f2l.inSolvesMs)}. The rest is finding pieces${moreTurns >= 2 ? `, and ${moreTurns} turns you do not need when you know it` : ""}.`;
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
      const text = `Turning takes you ${more(over(skills.hands))?.concat(" than") ?? "what"} sub-${c.level} allows, planning and seeing ${more(seeing) ?? "just as much as it allows"}.`;
      return c.limit === "eyes"
        ? `${text} ${SKILL_LABEL[largestSeeing(skills)]} is the largest part of that.`
        : over(skills.hands) - seeing > 0 && facts.f2l.learningMs >= LEARNING_MS
          ? `${text} But your F2Ls were still getting faster at the end, so part of that may be finding pieces.`
          : `${text} That is too close to call after one check-up.`;
    }
  }
}

/** One more sentence where the test knows why; null: it does not. */
export function reason(c: Checkup): string | null {
  const { cross, last } = c.facts;
  const look = lookSays(c.trials);
  if (c.limit === "last" && last.lookMs !== null && look)
    return look === "unknown"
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
export function changeText(change: Changed | null, on: string): string {
  if (!change) return `To see a change since ${on} it needs ${MIN_SOLVES} new solves.`;
  const { skill, fromMs, toMs, way, seenFromMs } = change;
  const both = `${SKILL_LABEL[skill]}: ${s1(toMs)} now, ${s1(fromMs)} on ${on}.`;
  if (way === "better") return `${both} Better by more than chance${skill === "last" ? "" : ", with cases you had not practised"}.`;
  if (way === "worse") return `${both} Slower by more than chance.`;
  return `${both} That may be chance: only a change of ${s1(Math.ceil(seenFromMs / 100) * 100)} or more can be seen.`;
}
