/**
 * The patterns sorted by what a cuber asks of them: which cases do I have no
 * good solution for, which slot do I not look ahead to, when does it break
 * down. What costs most turns comes first, so the first button on the page is
 * the thing to do.
 *
 * Pure.
 */

import { type Report, type Statement, type WeakCase, costOf } from "./patterns";

export type Question = "cases" | "slots" | "when";
export interface Answer {
  question: Question;
  /** cases: empty, they are in `weak`. */
  statements: Statement[];
  /** The cases without a good solution, dearest first. */
  weak: WeakCase[];
}
const SLOT_HABITS = new Set(["slot", "back", "hidden"]);
const questionOf = (s: Statement): Question => (s.type === "habit" && SLOT_HABITS.has(s.habit.kind) ? "slots" : s.type === "case" && s.weak.why !== "late" ? "cases" : "when");

export function answers(r: Report): Answer[] {
  const weak = r.weak.filter((w) => w.why !== "late");
  // a case that only comes late has its solution: when it breaks down is what it is about
  const said = new Set(r.statements.flatMap((s) => (s.type === "case" ? s.weak.caseId : [])));
  const late = r.weak.filter((w) => w.why === "late" && !said.has(w.caseId)).map((w): Statement => ({ type: "case", weak: w }));
  const all = [...r.statements, ...late].filter((s) => questionOf(s) !== "cases");
  const out = (["cases", "slots", "when"] as const).map((question): Answer & { cost: number } => {
    const statements = all.filter((s) => questionOf(s) === question);
    const mine = question === "cases" ? weak : [];
    return { question, statements, weak: mine, cost: Math.max(0, ...statements.map(costOf), ...mine.map((w) => w.cost)) };
  });
  return out.sort((a, b) => b.cost - a.cost).map(({ cost: _, ...a }) => a);
}
