/**
 * What a focus set says: after each solve (one sentence what happened, one
 * what to do), while it runs, and at its end. Kept apart from the numbers so
 * the wording can be read and tested in one place.
 *
 * Pure.
 */

import { type FocusResult, type FocusSet, judged, markText, summarise } from "./focusSet";
import { type FocusGoal, goalById, MEASURES } from "./goals";

/** A value over its mark: rounding must not say "0.9 s, the mark is 0.9 s". */
const over = (ms: number, max: number) => (markText(ms) === markText(max) ? `${(Math.max(ms, max + 10) / 1000).toFixed(2)} s` : markText(ms));

/** The solve against the set's goal. `advice`: what the takeaway says about the same topic, if anything. */
export function solveWords(s: Pick<FocusSet, "rules" | "cue">, r: FocusResult, advice: string | null): { what: string; next: string | null } {
  const rule = s.rules[0];
  const name = MEASURES[rule.measure].name;
  if (r.pass === null) return { what: "This one does not count for the set.", next: "A step it is about was skipped. Do one more." };
  if (rule.measure === "mistakes")
    return r.pass ? { what: "Passed. No mistake.", next: null } : { what: `Missed. ${r.value === null ? "This solve could not be read" : `Mistakes cost you ${markText(Math.max(100, r.value))}`}.`, next: advice ?? s.cue };
  if (r.pass) return { what: `Passed. ${name} ${markText(r.value!)}.`, next: null };
  if (r.missedGuard) {
    const g = r.missedGuard;
    return { what: `Missed: the goal was met, but ${MEASURES[g.measure].name === "F2L" ? "F2L" : MEASURES[g.measure].name.toLowerCase()} took ${over(g.value, g.max)}. The limit is ${markText(g.max)}.`, next: "Turn at your normal speed. Slower turning only hides the wait." };
  }
  return { what: `Missed. ${name} ${over(r.value!, rule.max)}, the mark is ${markText(rule.max)}.`, next: advice ?? s.cue };
}

/** "3 of 5 passed, 3 to go"; "8 solves to go" before the first. */
export function progressWords(s: FocusSet): string {
  const rs = judged(s);
  const left = s.size - rs.length;
  if (!rs.length) return `${left} ${left === 1 ? "solve" : "solves"} to go`;
  return `${rs.filter((r) => r.pass).length} of ${rs.length} passed, ${left} to go`;
}

/** "6 of 8 passed. Average 14.31, 0.4 s faster than usual." */
export function summaryWords(s: FocusSet): string {
  const x = summarise(s);
  const d = x.againstUsualMs;
  const usual = d === null ? "" : Math.abs(d) < 50 ? ", the same as usual" : `, ${markText(Math.abs(d))} ${d < 0 ? "faster" : "slower"} than usual`;
  return `${x.passed} of ${x.of} passed. Average ${((x.averageMs ?? 0) / 1000).toFixed(2)}${usual}.`;
}

/** What the next set would be, and why. A block of the plan: whether it got what was asked; the plan sets its next mark. */
export function nextWords(s: FocusSet): string {
  const x = summarise(s);
  if (s.block) return x.passed >= s.block.need ? `The plan asked for ${s.block.need}.` : `The plan asked for ${s.block.need}. The coach sets the next mark from this.`;
  // a caller's own goal has its own title only
  const mark = goalById(s.goal)?.next.replace("{mark}", markText(x.nextMark)) ?? markText(x.nextMark);
  if (x.reached) return "You are at the target. Pick another goal, or do it once more to keep it.";
  if (x.step === "tighter") return `Next set: ${mark}.`;
  if (x.step === "looser") return `That mark was too tight. Next set: ${mark}.`;
  return `Next set the same: ${mark}, until three in four pass.`;
}

export const startLabel = (g: Pick<FocusGoal, "button">, size: number): string => `Start ${size} solves ${g.button}`;
