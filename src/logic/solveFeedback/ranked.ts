/**
 * What the coach's ranking (coach/plan subjectsOf) puts first, as something
 * the Solve page can say. The page has questions of its own (patterns.ts), but
 * not an own opinion of what matters most: it speaks only about the subject
 * that today's practice is about, else the two pages send somebody two ways.
 *
 * Pure.
 */

import { markFor, type Subject } from "../coach/plan";
import { practiceKey } from "../practice/howTo";
import type { TopicId } from "./patterns";
import type { Finding } from "./session";

/** `topics`: the questions of patterns.ts that are about the same thing. */
export type Ranked = Finding & { topics: readonly TopicId[] };

export function topicsOf({ skill, part }: Pick<Subject, "skill" | "part">): TopicId[] {
  if (part === "mistakes") return ["mistake"];
  if (skill === "cross") return ["cross_wait"];
  if (skill === "first-pair") return ["first_pair"];
  // both are trained as one
  if (part === "oll_recog") return ["oll_look", "pll_look"];
  if (part === "pll_recog") return ["pll_look", "oll_look"];
  if (/^drill:[op]ll/.test(skill)) return ["alg_stop"];
  return skill === "last-turn" ? ["final_auf"] : [];
}

/** Under the name of its topic where it has one, so that the same is not said twice under two. */
export function rankedOf(s: Pick<Subject, "skill" | "part" | "why" | "how">): Ranked | null {
  if (!s.how) return null;
  const topics = topicsOf(s);
  return { id: topics[0] ?? `coach:${practiceKey(s)}`, what: s.why, how: s.how, goal: markFor(s.skill, "beat", s.how), topics };
}
