/**
 * What a drill is judged by in the timed solves: the thing it trains, not the
 * stage it is in. Somebody who no longer stops inside pairs makes as many
 * turns as before, and "Turning in F2L" says that nothing happened. The skill
 * alone does not tell: one drill trains several weaknesses, the block's entry
 * (practice/howTo) knows which.
 *
 * Checked with made-up solvers whose fault is cured, half cured, or as before
 * (testing/cured, docs/coach/07-simulated-learners.md, "Third round"). A narrower measure
 * is used only where that showed the wider one to miss cures.
 *
 * Pure.
 */

import type { PracticeRef } from "../practice/howTo";
import { paceIn } from "../turnSpeed";
import type { CoachRow, PairRow, SkillId } from "./types";

/** Of a skill, the part that is trained and judged where that is less than its name says; the words are in review. */
export type What = "cross-turns" | "f2l-turns" | "cross-mistakes" | "f2l-mistakes" | "top-mistakes" | "slot-wait" | "pair-wait" | "inside" | "pace";
/** "gap": one wait, ms over the turn allowance. "pace": against the turns around it, 1 is like them. */
export type Unit = "ms" | "gap" | "turns" | "pace";
export interface Measure {
  /** Null: this solve says nothing about it. */
  of: (r: CoachRow) => number | null;
  unit: Unit;
  what: What | null;
}
/** What one of the unit costs a solve, ms, to put changes next to each other. Roughly: a turn; a sequence 60 % too slow costs 0.1 s (docs/coach/09-turning.md). */
export const WORTH: Record<Unit, number> = { ms: 1, gap: 1, turns: 200, pace: 170 };
/** A change worth having, in the unit: "no change" needs solves enough to rule it out. Ours. */
export const WORTH_HAVING: Record<Unit, number> = { ms: 300, gap: 300, turns: 1.5, pace: 0.15 };

/** Asked of single cases: they come up in one solve of twenty. */
export const isCase = (skill: SkillId) => /^(drill|learn|fix|alike):/.test(skill);

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** What these change is how many turns it takes, not the stops. */
const CROSS_TURNS: readonly string[] = ["cross-moves", "cross-along", "cross-bottom-turn"];

export function measureOf(skill: SkillId, how: PracticeRef | null = null, slotOf: (p: PairRow) => PairRow["slot"] = (p) => p.slot): Measure {
  const ms = (of: Measure["of"], what: What | null = null): Measure => ({ of, unit: "ms", what });
  const gap = (of: Measure["of"], what: What | null = null): Measure => ({ of, unit: "gap", what });
  const look = (n: number) => (r: CoachRow) => (r.pairs[n - 1]?.ok ? r.pairs[n - 1].look : null);
  const [kind, k, ...rest] = skill.split(":") as [string, "oll" | "pll" | "f2l", ...string[]];
  const name = rest.join(":");

  // what goes wrong is no part of any stage's time (rows)
  if (how?.id === "cross-undo") return ms((r) => r.wrongIn.cross, "cross-mistakes");
  if (how?.id === "undo-start" || how?.id === "undo-inside") return ms((r) => r.wrongIn.f2l, "f2l-mistakes");
  if (how?.id === "auf-before") return ms((r) => r.wrong.auf, "top-mistakes");

  if (skill === "cross") return how && CROSS_TURNS.includes(how.id) ? { of: (r) => (r.cross.ok ? r.cross.moves : null), unit: "turns", what: "cross-turns" } : ms((r) => r.parts.cross);
  // one corner, one edge: the steps to the pair
  if (skill === "first-pair" || skill === "first-corner" || skill === "first-edge") return gap(look(1));
  if (skill === "two-pairs") return gap(look(2));
  if (skill === "lookahead") {
    if (how?.id === "late-pair" && how.pair) return gap(look(how.pair), "pair-wait");
    // (the first pair is seen before the clock runs)
    if (how?.id === "slot-unseen" && how.slots?.length) return gap((r) => mean(r.pairs.filter((p, i) => i > 0 && p.ok && how.slots!.includes(slotOf(p)!)).map((p) => p.look)), "slot-wait");
    // between the pairs: the first one, and stops inside a pair, have drills of their own
    return ms((r) => {
      const m = mean(r.pairs.slice(1).filter((p) => p.ok).map((p) => p.look));
      return m === null ? null : m * 3;
    });
  }
  // a pair with a mistake says nothing of the others: the fair ones stand for all four
  const four = (f: (p: PairRow) => number) => (r: CoachRow) => {
    const m = mean(r.pairs.filter((p) => p.ok).map(f));
    return m === null ? null : m * 4;
  };
  if (kind === "slots" && (how?.id === "pair-stop" || how?.id === "pair-end")) return ms(four((p) => p.pause), "inside");
  if (skill === "slots:moves" && how?.id === "f2l-moves") return { of: four((p) => p.moves), unit: "turns", what: "f2l-turns" };
  if (skill === "slots:all" || skill === "slots:moves" || skill === "f2l-cases") return ms((r) => r.parts.f2l_turn);
  if (kind === "slots") {
    const slots = k.split("+");
    return ms((r) => {
      const ps = r.pairs.filter((p) => p.ok && slots.includes(slotOf(p) ?? ""));
      return ps.length === slots.length ? ps.reduce((a, p) => a + p.look + p.pause + p.turn, 0) : null;
    });
  }
  if (skill === "recog:oll" || skill === "ll-flow") return gap((r) => (r.oll.ok ? r.oll.look : null));
  if (skill === "recog:pll" || skill === "ll-flow:pll") return gap((r) => (r.pll.ok ? r.pll.look : null));
  if (skill === "last-turn") return gap((r) => (r.pll.ok ? r.lastAuf : null));
  if (kind === "turns") {
    const sequence = how?.sequence?.length ? how.sequence : k.split(" ");
    return { of: (r) => (r.turns ? paceIn(r.turns, sequence, how?.turns) : null), unit: "pace", what: "pace" };
  }
  if (skill === "clean") return ms((r) => r.parts.mistakes);
  if (isCase(skill)) {
    // (which F2L pair a mistake was in is not kept: what the case took, all in all)
    if (k === "f2l") return ms((r) => r.pairs.filter((p) => p.ok && p.case === `f2l:${name}`).map((p) => p.look + p.pause + p.turn)[0] ?? null);
    if (kind === "drill" || kind === "learn") return ms((r) => (r[k].ok && r[k].case === name ? r[k].look + r[k].exec : null));
    // what went wrong whenever the case, or one of them, came up
    const names = name.split("+").filter(Boolean);
    return ms((r) => (r[k].case !== null && (!names.length || names.includes(r[k].case)) ? r.wrongIn[k] : null));
  }
  return ms((r) => r.ms);
}
