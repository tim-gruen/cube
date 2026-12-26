/**
 * The patterns in words: what happens and what starts exactly the practice
 * for it. How to do it is in howTo.ts. Only what the turns show is stated.
 *
 * Pure.
 */

import type { PairSlot } from "../lookahead/turns";
import type { Focus } from "./focus";
import { SLOT_WORDS } from "./held";
import { GOAL, type HowTo, ORDER_WORDS as ORDER, PASSES, SET, type WeaknessKey, howTo } from "./howTo";
import { type Efficiency, type Goal, type Habit, type HabitKind, LONG, type Report, type SetResult, type Statement, type WeakCase } from "./patterns";

export type Practice =
  /** The lookahead drill; `pace`: at this beat; `slower`: one step under the one it has got to; `goal`: what the set is counted by. */
  | { type: "drill"; focus: Focus | null; pace?: number; slower?: true; goal?: Goal }
  /** Drill Algorithms on this case. */
  | { type: "case"; caseId: string; slot: PairSlot; variantId?: string }
  /** Timed solves. */
  | { type: "solves" };

export interface StatementText {
  key: WeaknessKey;
  /** What happens. */
  title: string;
  /** How to do it better, what the button starts, and when it is done. */
  how: HowTo;
  /** What it is seen in. */
  counts: string;
  button: string;
  practice: Practice;
}

const n1 = (x: number) => String(Math.round(x));
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
/** "F2L 25" in a sentence. */
export const caseName = (id: string) => id.replace("F2L ", "F2L case ");

const HABIT_KEY: Record<HabitKind, WeaknessKey> = { slot: "f2l-slot", back: "f2l-back", hidden: "f2l-hidden", stuck: "f2l-stuck", order: "f2l-order", long: "f2l-after-long", "after-back": "f2l-after-back", turned: "f2l-after-rotation" };
/** Title, button, and what the drill's F2Ls are picked for (null: any, one step slower). */
function habitParts(h: Habit): [title: string, button: string, focus: Focus | null] {
  const slower = "Practise a little slower";
  switch (h.kind) {
    case "slot":
      return [`The ${SLOT_WORDS[h.slot!]} pair often comes late.`, `Practise ${SLOT_WORDS[h.slot!]}`, { kind: "slot", slot: h.slot! }];
    case "back":
      return ["Pairs at the back often come late.", "Practise the back", { kind: "back" }];
    case "hidden":
      return ["Pairs with a piece in the back left slot often come late.", "Practise hidden pieces", { kind: "hidden" }];
    case "stuck":
      return ["Pairs with a piece stuck in another slot often come late.", "Practise stuck pieces", { kind: "stuck" }];
    case "order":
      return [`The ${ORDER[h.order! - 1]} pair often comes late.`, h.order === 1 ? "Do timed solves" : slower, null];
    case "long":
      return [`After a pair of ${LONG} turns or more, the next often comes late.`, slower, null];
    case "after-back":
      return ["After a pair at the back, the next often comes late.", "Practise the back", { kind: "back" }];
    case "turned":
      return ["When you turn the whole cube, the pair often comes late.", slower, null];
  }
}
function habitText(h: Habit): StatementText {
  const [title, button, focus] = habitParts(h);
  const key = HABIT_KEY[h.kind];
  const goal: Goal = { key, habit: { kind: h.kind, slot: h.slot, order: h.order } };
  return {
    key,
    title,
    how: howTo(key, h),
    counts: `Late ${times(h.broke)} in ${h.n}, ${h.kind === "back" ? "those in front" : "the others"} ${times(h.restBroke)} in ${h.restN}.`,
    button,
    practice: h.kind === "order" && h.order === 1 ? { type: "solves" } : { type: "drill", focus, ...(focus ? {} : { slower: true }), goal },
  };
}

/** What the drill's F2Ls are picked for. */
export function focusText(f: Focus): string {
  switch (f.kind) {
    case "slot":
      return `F2Ls with a harder ${SLOT_WORDS[f.slot]} pair.`;
    case "back":
      return "F2Ls with harder pairs at the back.";
    case "hidden":
      return "F2Ls with pieces in the back left slot.";
    case "stuck":
      return "F2Ls with pieces stuck in other slots.";
  }
}

const more = (used: number, good: number) => n1(Math.max(1, used - good));
export function statementText(s: Statement): StatementText {
  switch (s.type) {
    case "habit":
      return habitText(s.habit);
    case "pace": {
      const { holds, breaks, below, above } = s.pace;
      return {
        key: "f2l-pace",
        title: `From ${breaks} turns a minute on, pairs come late.`,
        how: howTo("f2l-pace", s.pace),
        counts: `From ${breaks} on, ${above.broke} of ${above.n} pairs were late, below it ${below.broke} of ${below.n}.`,
        button: `Practise at ${holds}`,
        practice: { type: "drill", focus: null, pace: holds, goal: { key: "f2l-pace", holds } },
      };
    }
    case "stuck":
      return {
        key: "f2l-stuck-turns",
        title: `Pairs with a stuck piece take you ${more(s.stuck.used, s.stuck.good)} turns too many.`,
        how: howTo("f2l-stuck-turns"),
        counts: `${n1(s.stuck.used)} turns on average in ${s.stuck.n} pairs, about ${n1(s.stuck.good)} are enough.`,
        button: "Practise stuck pieces",
        practice: { type: "drill", focus: { kind: "stuck" }, goal: { key: "f2l-stuck-turns" } },
      };
    case "waste": {
      const { key, n, f2ls, turns } = s.waste;
      return {
        key,
        title: key === "f2l-filler" ? "You often make turns for nothing." : "Pairs often go in wrong or come out again.",
        how: howTo(key),
        counts: `In ${n} of ${f2ls} F2Ls, about ${n1(turns)} turns each time.${key === "f2l-filler" ? " The top back and forth, moves taken back, or a detour." : ""}`,
        button: "Practise a little slower",
        practice: { type: "drill", focus: null, slower: true, goal: { key } },
      };
    }
    case "case":
      return { key: "f2l-case", title: weakText(s.weak), how: howTo("f2l-case", s.weak), counts: weakCounts(s.weak), button: "Practise this case", practice: { type: "case", caseId: s.weak.caseId, slot: s.weak.slot } };
  }
}

const GOAL_PAIRS: Record<HabitKind, string> = { slot: "", back: "Pairs at the back", hidden: "Pairs with a piece at the back left", stuck: "Pairs with a stuck piece", order: "", long: "Pairs after a long one", "after-back": "Pairs after one at the back", turned: "Pairs you turned the cube for" };
/** A set against what it was for: "Back left pair: 7 of 9 in time. The goal is 8 in 10." */
export function setText(goal: Goal, r: SetResult): string {
  if (goal.habit) {
    const { kind, slot, order } = goal.habit;
    const name = slot ? `${SLOT_WORDS[slot]} pair` : order ? `${ORDER[order - 1]} pair` : GOAL_PAIRS[kind];
    const pairs = name[0].toUpperCase() + name.slice(1);
    if (!r.n) return `${pairs}: none in this set.`;
    return `${pairs}: ${r.good} of ${r.n} in time. ${r.done ? "That is the goal." : `The goal is ${GOAL * 10} in 10.`}`;
  }
  if (goal.key === "f2l-filler" || goal.key === "f2l-wrong") {
    const what = goal.key === "f2l-filler" ? "turns for nothing" : "a pair put in wrong or taken out again";
    return `${r.n - r.good} of ${r.n} had ${what}. ${r.done ? "That is the goal." : `The goal is at most ${goal.key === "f2l-filler" ? 2 : 1}.`}`;
  }
  return `${r.good} of ${r.n} passed. ${r.done ? "That is the goal." : `The goal is ${PASSES} of ${SET}.`}`;
}

export function weakText(w: WeakCase): string {
  const name = caseName(w.caseId);
  if (w.why === "lost") return `${name} often goes wrong.`;
  if (w.why === "many") return `${name}: you solve it another way each time.`;
  return `${name} takes you ${n1(w.used)} turns, ${n1(w.good)} are enough.`;
}
export function weakCounts(w: WeakCase): string {
  const parts = [`Seen ${w.n} times`, ...(w.why === "long" ? [] : [`${n1(w.used)} turns on average, ${n1(w.good)} are enough`]), ...(w.broke ? [`late ${times(w.broke)}`] : []), ...(w.ways > 2 ? [`${w.ways} different ways`] : [])];
  return `${parts.join(", ")}.`;
}

/** "Your F2L takes 35 turns, good solutions of the same pairs 29." */
export const efficiencyText = (e: Efficiency): string => {
  const [used, good] = [Math.round(e.used), Math.round(e.good)];
  return used > good ? `Your F2L takes ${used} turns. Good solutions of the same pairs take ${good}.` : `Your F2L takes ${used} turns, no more than good solutions do.`;
};
export function trendText(e: Efficiency): string | null {
  if (!e.trend) return null;
  const { diff, p } = e.trend;
  if (p >= 0.05 || Math.abs(diff) < 1) return "No clear change lately.";
  return diff < 0 ? `${n1(-diff)} fewer too many than before.` : `${n1(diff)} more too many than before.`;
}

/** Said under the slots when no gyroscope knew how the cube was held. */
export const NOT_HELD = "Slots are named as at the start of an F2L. Only a gyroscope sees when you turn the whole cube.";

/** When there is nothing to state: why, and what is missing. */
export function silence(r: Report): string {
  const n = r.f2ls.drill + r.f2ls.solve;
  if (!r.enough) return n === 0 ? "Nothing to show yet. After about 10 F2Ls this page tells you where looking ahead breaks down." : `${r.more} more ${r.more === 1 ? "F2L" : "F2Ls"} until patterns can show. A clear one usually takes about 30.`;
  return n < 30 ? "No pattern stands out yet. A weak slot usually shows after 30 to 60 F2Ls." : "No pattern stands out. Late pairs are spread evenly.";
}
