/**
 * The exercises by name. There are over twenty drills and the user should not
 * have to learn them: six names, the same on every page of the coach, and what
 * exactly is asked stands under the name (docs/coach/14-critique-2.md, 3).
 *
 * Pure.
 */

import { type SkillId, type StoredBlock, isSolves } from "./types";

export function exerciseName(b: Pick<StoredBlock, "skill">): string {
  const skill: SkillId = b.skill;
  if (skill === "solves:warm-up") return "Warm up";
  if (skill === "solves") return "Solves";
  if (isSolves(skill) || skill === "clean") return "Solves with one task";
  if (skill === "cross" || skill.startsWith("first-") || skill === "two-pairs") return "Cross and first pair";
  if (skill === "lookahead") return "Finding pairs";
  if (skill.startsWith("slots:") || skill === "f2l-cases") return "Shorter pairs";
  if (/^(drill|learn|fix|turns):/.test(skill)) return "One algorithm";
  return "Seeing the last layer";
}
/** What it is practised on: one picture each, the same wherever the exercise is named (components/practice/KindSymbol). */
export type ExerciseKind = "cross" | "pairs" | "last-layer" | "algorithm" | "turning" | "solve";
export function exerciseKind({ skill }: Pick<StoredBlock, "skill">): ExerciseKind {
  if (isSolves(skill) || skill === "clean") return "solve";
  if (skill === "cross" || skill.startsWith("first-") || skill === "two-pairs") return "cross";
  if (skill === "lookahead" || skill.startsWith("slots:") || skill === "f2l-cases") return "pairs";
  if (skill.startsWith("turns:")) return "turning";
  return /^(drill|learn|fix):/.test(skill) ? "algorithm" : "last-layer";
}
/** For the middle of a sentence. */
export const midSentence = (name: string) => name[0].toLowerCase() + name.slice(1);
/** Of several blocks, each name once. */
export const exerciseNames = (bs: readonly Pick<StoredBlock, "skill">[]): string[] => [...new Set(bs.map(exerciseName))];
