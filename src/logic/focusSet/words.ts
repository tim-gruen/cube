/**
 * What a focus set says: after each solve (one sentence what happened, one
 * what to do), while it runs, and at its end. Kept apart from the numbers so
 * the wording can be read and tested in one place.
 *
 * Pure.
 */

import { judgedTime } from "../algDrill/judged";
import { type FocusResult, type FocusSet, judged, markText, summarise } from "./focusSet";
import type { InsideStop } from "../lookahead/insideStop";
import { pairName, stoppedIn } from "../lookahead/words";
import { INSIDE, howTo } from "../practice/howTo";
import { type FocusGoal, goalById, MEASURES } from "./goals";

/** The solve against the set's goal, and the one thing to think of. `mistake`: what went wrong, where the set is about that; `stop`: which pair it stopped in; `where`: where the longest stop of its F2L was (coach/progress longestStop). */
export function solveWords(s: Pick<FocusSet, "rules" | "cue">, r: FocusResult, mistake: string | null = null, stop: InsideStop | null = null, where: { pair: number; inside: boolean } | null = null): { what: string; next: string | null } {
  const rule = s.rules[0];
  const name = MEASURES[rule.measure].name;
  if (r.pass === null) return { what: "This one does not count for the set.", next: "A step it is about was skipped. Do one more." };
  if (rule.measure === "mistakes")
    return r.pass ? { what: "Passed. No mistake.", next: null } : { what: `Missed. ${mistake ?? (r.value === null ? "This solve could not be read." : `Mistakes cost you ${markText(Math.max(100, r.value))}.`)}`, next: s.cue };
  if (rule.measure === "f2l_inside" && !r.pass && stop) return { what: `Missed. ${stoppedIn(stop.ms, stop.pair, stop.colours)}`, next: stop.next };
  if (rule.measure === "f2l_inside") return r.pass ? { what: "Passed. No stop inside a pair.", next: null } : { what: `Missed. You stopped ${r.value === null ? "" : `${markText(r.value)} `}inside a pair.`, next: INSIDE.whole };
  if (rule.measure === "f2l_turns" && r.value !== null) return r.pass ? { what: `Passed. F2L in ${r.value} turns.`, next: null } : { what: `Missed. F2L took ${r.value} turns, ${rule.max} are asked.`, next: s.cue };
  if (r.pass) return { what: `Passed. ${name} ${judgedTime(r.value!, rule.max)}.`, next: null };
  if (r.missedGuard) {
    const g = r.missedGuard;
    return { what: `Missed: the goal was met, but ${MEASURES[g.measure].name === "F2L" ? "F2L" : MEASURES[g.measure].name.toLowerCase()} took ${judgedTime(g.value, g.max)}. The limit is ${markText(g.max)}.`, next: s.cue };
  }
  if (rule.measure === "f2l_stop" && where) {
    const over = `${judgedTime(r.value!, rule.max)}`;
    const mark = `The mark is ${markText(rule.max)}.`;
    // what helps against a stop inside a pair makes the wait before it longer at first, and the other way round: so by where it was
    if (where.inside) return { what: `Missed. You stopped ${over} in the ${pairName(where.pair)} pair${stop?.colours ? `, ${stop.colours}` : ""}. ${mark}`, next: stop?.next ?? INSIDE.whole };
    return { what: `Missed. You waited ${over} before the ${pairName(where.pair)} pair. ${mark}`, next: howTo({ id: where.pair === 1 ? "first-pair" : "f2l-pauses" }).cue };
  }
  return { what: `Missed. ${name} ${judgedTime(r.value!, rule.max)}, the mark is ${markText(rule.max)}.`, next: s.cue };
}

/** "3 of 5 passed, 3 to go"; "8 solves to go" before the first. */
export function progressWords(s: FocusSet): string {
  const rs = judged(s);
  const left = s.size - rs.length;
  if (!rs.length) return `${left} ${left === 1 ? "solve" : "solves"} to go`;
  return `${rs.filter((r) => r.pass).length} of ${rs.length} passed, ${left} to go`;
}

/** "6 of 8 passed. Average 14.31, usually 14.40." `slow`: on purpose, so no time is said. */
export function summaryWords(s: FocusSet, slow = false): string {
  const x = summarise(s);
  // both numbers, no "faster": five or eight solves cannot show that
  const usual = s.usualMs === null ? "" : `, usually ${(s.usualMs / 1000).toFixed(2)}`;
  const head = s.block && x.passed >= s.block.need ? `Passed: ${x.passed} of ${x.of}.` : `${x.passed} of ${x.of} passed.`;
  if (slow) return `${head} They were slow on purpose and stay out of your averages.`;
  return `${head} Average ${((x.averageMs ?? 0) / 1000).toFixed(2)}${usual}.`;
}

/** What the next set would be, and why. A block of the plan: what was asked, if that was missed ("" else); the plan sets its next mark. */
export function nextWords(s: FocusSet): string {
  const x = summarise(s);
  if (s.block) return x.passed >= s.block.need ? "" : `The plan asked for ${s.block.need}. The coach sets the next mark from this.`;
  // a caller's own goal has its own title only
  const mark = goalById(s.goal)?.next.replace("{mark}", markText(x.nextMark)) ?? markText(x.nextMark);
  if (x.reached) return "You are at the target. Pick another goal, or do it once more to keep it.";
  if (x.step === "tighter") return `Next set: ${mark}.`;
  if (x.step === "looser") return `That mark was too tight. Next set: ${mark}.`;
  return `Next set the same: ${mark}, until three in four pass.`;
}

export const startLabel = (g: Pick<FocusGoal, "button">, size: number): string => `Start ${size} solves ${g.button}`;
