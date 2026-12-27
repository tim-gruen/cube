/**
 * The names of the exercises, one word for one thing wherever the coach
 * speaks: six of them, each with its easier and harder steps. Which step it is
 * and how many tries there are says the block's title ("10 crosses with the
 * first pair"), so a name never has to.
 *
 * Pure.
 */

import type { SkillId } from "./types";

export type ExerciseName = "Cross and first pair" | "Finding pairs" | "Shorter pairs" | "Seeing the last layer" | "One algorithm" | "Solves with one task";

const BY_KIND: Record<string, ExerciseName> = {
  cross: "Cross and first pair",
  "first-corner": "Cross and first pair",
  "first-edge": "Cross and first pair",
  "first-pair": "Cross and first pair",
  "two-pairs": "Cross and first pair",
  lookahead: "Finding pairs",
  slots: "Shorter pairs",
  "f2l-cases": "Shorter pairs",
  recog: "Seeing the last layer",
  alike: "Seeing the last layer",
  "ll-flow": "Seeing the last layer",
  "last-turn": "Seeing the last layer",
  drill: "One algorithm",
  fix: "One algorithm",
  learn: "One algorithm",
  turns: "One algorithm",
  clean: "Solves with one task",
};

/** null: solves without a task (to warm up, or all there is for a beginning), which are just solves. */
export function exerciseName(skill: SkillId): ExerciseName | null {
  if (skill === "solves" || skill === "solves:warm-up") return null;
  // an F2L case is drilled as an algorithm, but it is practised to make the pair shorter
  if (/^(drill|fix|learn):a?f2l:/.test(skill)) return "Shorter pairs";
  return skill.startsWith("solves:") ? "Solves with one task" : (BY_KIND[skill.split(":")[0]] ?? null);
}

/** What the coach calls a block: the exercise, else its title without the details. */
export const blockName = (b: { skill: SkillId; title: string }): string => exerciseName(b.skill) ?? b.title.split(",")[0];
