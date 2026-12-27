/**
 * The patterns in words: what happens, and which entry of the one catalogue
 * (logic/practice/howTo) says how to train it. Every page that names an F2L
 * pattern takes its sentence from here, so it has one name and one number
 * everywhere. Only what the turns show is stated.
 *
 * Pure.
 */

import { clearly } from "../coach/stats";
import { choiceText } from "../example/choiceHabit";
import type { Step } from "../lookahead/steps";
import type { PracticeRef } from "../practice/howTo";
import { GROUP_WORDS } from "../practice/mistakes";
import type { Slot } from "../insights/types";
import type { Focus } from "./focus";
import { ENDS, type Halts } from "./halts";
import { SLOT_WORDS } from "./held";
import { type Efficiency, type Goal, type Habit, type HabitKind, LONG, type Report, type SetResult, type Statement, type WeakCase } from "./patterns";

export interface StatementText {
  /** What happens. */
  title: string;
  /** How to train it. */
  how: PracticeRef;
  /** What it is seen in. */
  counts: string;
  /** Both in one sentence, for a page that says no more of it. */
  line: string;
}

const ORDER = ["first", "second", "third", "last"] as const;
const n1 = (x: number) => String(Math.round(x));
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

/** "three of four", "one of five", "almost all". */
function shareText(x: number): string {
  if (x >= 0.93) return "almost all";
  const WORDS: [number, string][] = [[0.1, "one of ten"], [0.2, "one of five"], [0.25, "one of four"], [1 / 3, "one of three"], [0.4, "two of five"], [0.5, "half of the"], [0.6, "three of five"], [2 / 3, "two of three"], [0.75, "three of four"], [0.8, "four of five"], [0.9, "nine of ten"]];
  return x < 0.07 ? "hardly any" : WORDS.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[1];
}

function habitText(h: Habit): StatementText {
  const [title, how] = ((): [string, PracticeRef] => {
    switch (h.kind) {
      case "slot":
        return [`The ${SLOT_WORDS[h.slot!]} pair often comes late.`, { id: "slot-unseen", slots: [h.slot!] }];
      case "back":
        return ["Pairs at the back often come late.", { id: "slot-unseen", slots: ["BR", "BL"] }];
      case "hidden":
        return ["Pairs with a piece in the back left slot often come late.", { id: "hidden-piece" }];
      case "stuck":
        return ["Pairs with a piece stuck in another slot often come late.", { id: "stuck-piece" }];
      case "order":
        return [`The ${ORDER[h.order! - 1]} pair often comes late.`, h.order === 1 ? { id: "first-pair" } : h.order === 2 ? { id: "second-pair" } : { id: "late-pair", pair: h.order! }];
      case "long":
        return [`After a pair of ${LONG} turns or more, the next often comes late.`, { id: "after-long" }];
      case "after-back":
        return ["After a pair at the back, the next often comes late.", { id: "after-back" }];
      case "turned":
        return ["When you turn the whole cube, the pair often comes late.", { id: "rotations" }];
    }
  })();
  const seen = `${times(h.broke)} in ${h.n}`;
  const share = shareText(h.broke / Math.max(1, h.n));
  const subject = title.slice(0, -1).replace("often come", "come");
  const line =
    h.kind === "back"
      ? `${share[0].toUpperCase()}${share.slice(1)} pairs at the back come late. In front it is ${shareText(h.restBroke / Math.max(1, h.restN)).replace("half of the", "half of them")}.`
      : `${subject} in ${share} ${h.kind === "order" || h.kind === "slot" ? "solves" : "cases"}.`;
  const counts = `Late ${seen}, ${h.kind === "back" ? "those in front" : "the others"} ${times(h.restBroke)} in ${h.restN}.${h.shown && h.shown.n >= 5 ? ` Shown before its turn, you did not have it ${times(h.shown.missed)} in ${h.shown.n}.` : ""}`;
  return { title, how, line, counts: h.atStart ? `${counts} ${NOT_HELD}` : counts };
}

const more = (used: number, good: number) => n1(Math.max(1, used - good));
export function statementText(s: Statement): StatementText {
  switch (s.type) {
    case "habit":
      return habitText(s.habit);
    case "pace": {
      const { holds, breaks, below, above } = s.pace;
      const title = `From ${breaks} turns a minute on, pairs come late.`;
      return { title, line: title, how: { id: "pace-limit", holds, breaks }, counts: `From ${breaks} on, ${above.broke} of ${above.n} pairs were late, below it ${below.broke} of ${below.n}.` };
    }
    case "stuck": {
      const title = `Pairs with a stuck piece take you ${more(s.stuck.used, s.stuck.good)} turns too many.`;
      return {
        title,
        line: title,
        how: { id: "stuck-piece" },
        counts: `${n1(s.stuck.used)} turns on average in ${s.stuck.n} pairs, about ${n1(s.stuck.good)} are enough.`,
      };
    }
    case "waste": {
      const { key, n, f2ls, turns, inside } = s.waste;
      const title = key === "filler" ? `You often make ${GROUP_WORDS[inside ? "undo-inside" : "undo-start"]}.` : "Pairs often go in wrong or come out again.";
      return {
        title,
        line: `${title.slice(0, -1)}, in ${n} of ${f2ls} F2Ls.`,
        how: { id: key === "wrong" ? "wrong-slot" : inside ? "undo-inside" : "undo-start" },
        counts: `In ${n} of ${f2ls} F2Ls, about ${n1(turns)} turns each time.${key === "filler" ? " The top back and forth, turns taken back, or a detour." : ""}`,
      };
    }
    case "choice":
      return { ...choiceText(s.choice), how: { id: "pair-choice" } };
    case "case":
      return { title: weakText(s.weak), line: weakText(s.weak), how: weakHow(s.weak), counts: weakCounts(s.weak) };
  }
}
/**
 * Stops inside the pairs: where they are, so what to practise. `ms`: how long
 * they are in a solve, as the page shows it elsewhere.
 */
export function haltText(h: Halts, ms: number): Omit<StatementText, "line"> {
  const s = (ms / 1000).toFixed(1);
  const three = ENDS === 3 ? "three" : String(ENDS);
  if (h.where === "cases") {
    const [a, b] = h.cases;
    const rest = { n: h.n - h.cases.reduce((x, c) => x + c.n, 0), halts: h.halts - h.cases.reduce((x, c) => x + c.halts, 0) };
    return {
      title: `You stop inside ${b ? `some pairs, most of all ${a.caseId} and ${b.caseId}` : `one pair, ${a.caseId}`}.`,
      how: { id: "pair-stop", kind: "f2l", name: a.caseId },
      counts: `In ${a.caseId} you stopped ${times(a.halts)} in ${a.n}, in your other cases about ${times(Math.round((10 * rest.halts) / Math.max(1, rest.n)))} in 10.`,
    };
  }
  const counts = `You stopped inside ${h.halts} of ${h.n} pairs. ${h.where === "late" ? `${h.late} of these stops came before the last ${three} turns` : `${h.early} of these stops came within the first ${three} turns`}.`;
  if (h.where === "early") return { title: `You stop inside your pairs for ${s} s a solve, mostly within their first ${three} turns.`, how: { id: "pair-stop" }, counts };
  if (h.where === "late") return { title: `You stop inside your pairs for ${s} s a solve, mostly before their last ${three} turns.`, how: { id: "pair-end" }, counts };
  return { title: `You stop inside your pairs for ${s} s a solve.`, how: { id: "pair-stop" }, counts };
}
/** No good way yet: that is what to learn. A good one is trained slowly where turns are taken back, and found sooner where only the stop before it is long. */
export const weakHow = (w: Pick<WeakCase, "caseId" | "slot" | "why">): PracticeRef => ({ id: w.why === "wasted" ? "alg-wrong" : w.why === "late" ? "case-late" : "case-long", kind: "f2l", name: w.caseId, slots: [w.slot] });

/** How the lookahead drill trains an entry: what its F2Ls are picked for, the beat, and what is counted of them. */
export interface DrillSetup {
  /** The step of the drill it asks for; null: the one the solver is at. */
  step: Step | null;
  focus: Focus | null;
  /** At this beat. */
  pace: number | null;
  /** One step under the beat it has got to. */
  slower: boolean;
  goal: Goal | null;
}
export function drillSetup(how: PracticeRef | null): DrillSetup {
  const any: DrillSetup = { step: null, focus: null, pace: null, slower: false, goal: null };
  const slots: Slot[] = how?.slots?.length ? how.slots : ["BR", "BL"];
  switch (how?.id) {
    case "find-first":
      return { ...any, step: "find" };
    case "two-in-one":
      return { ...any, step: "two" };
    case "slot-unseen":
      return slots.length === 1 ? { ...any, focus: { kind: "slot", slot: slots[0] }, goal: { habit: { kind: "slot", slot: slots[0] } } } : { ...any, focus: { kind: "back" }, goal: { habit: { kind: "back" } } };
    case "hidden-piece":
      return { ...any, focus: { kind: "hidden" }, goal: { habit: { kind: "hidden" } } };
    case "stuck-piece":
      return { ...any, focus: { kind: "stuck" }, goal: { habit: { kind: "stuck" } } };
    case "after-back":
      return { ...any, focus: { kind: "back" }, goal: { habit: { kind: "after-back" } } };
    case "after-long":
      return { ...any, slower: true, goal: { habit: { kind: "long" } } };
    case "late-pair":
      return { ...any, slower: true, goal: how.pair ? { habit: { kind: "order", order: how.pair } } : null };
    // turning before the pair is found: that is what the first step takes away
    case "undo-start":
      return { ...any, step: "find" };
    case "pair-choice":
      return { ...any, slower: true, goal: { choice: true } };
    case "pace-limit":
      return { ...any, step: "beat", pace: how.holds ?? null };
    case "case-late":
      return how.name ? { ...any, focus: { kind: "case", caseId: how.name, slot: how.slots?.[0] ?? "FR" }, goal: { caseId: how.name } } : any;
    default:
      return any;
  }
}
/** After "8 F2Ls": " with more work at the back". */
export function drillText(how: PracticeRef | null, step: Step = "beat"): string {
  const { focus, pace, slower } = drillSetup(how);
  if (how?.id === "pair-choice") return ", the easiest pair first";
  if (step !== "beat" && !focus) return step === "find" ? " with the next pair found first" : " two pairs at a time";
  if (pace) return ` at ${pace} turns a minute`;
  if (slower) return " to a slower beat";
  switch (focus?.kind) {
    case "slot":
      return ` with a harder ${SLOT_WORDS[focus.slot]} pair`;
    case "back":
      return " with more work at the back";
    case "hidden":
      return " with pieces in the back left slot";
    case "stuck":
      return " with pieces stuck in other slots";
    case "case":
      return ` with ${focus.caseId} after an easy pair`;
    default:
      return " to a beat";
  }
}

const GOAL_PAIRS: Record<HabitKind, string> = { slot: "", back: "Pairs at the back", hidden: "Pairs with a piece at the back left", stuck: "Pairs with a stuck piece", order: "", long: "Pairs after a long one", "after-back": "Pairs after one at the back", turned: "Pairs you turned the cube for" };
/** What a set shows of what it was for: "Back left pair: 7 of 9 in time." Whether the set is passed is the block's to say. */
export function setText(goal: Goal, r: SetResult): string | null {
  if (!r.n) return null;
  if ("waste" in goal) return `${r.n - r.good} of ${r.n} had ${goal.waste === "filler" ? "turns for nothing" : "a pair put in wrong or taken out again"}.`;
  if ("choice" in goal) return `${r.n} times a pair was clearly easier than others. You took it ${r.good === r.n ? "every time" : r.good ? times(r.good) : "never"}.`;
  if ("caseId" in goal) return `${goal.caseId}: ${r.good} of ${r.n} in time.`;
  const { kind, slot, order } = goal.habit;
  const name = slot ? `${SLOT_WORDS[slot]} pair` : order ? `${ORDER[order - 1]} pair` : GOAL_PAIRS[kind];
  return `${name[0].toUpperCase()}${name.slice(1)}: ${r.good} of ${r.n} in time.`;
}

export function weakText(w: WeakCase): string {
  const name = w.caseId;
  if (w.why === "late") return `${name} often comes late.`;
  if (w.why === "wasted") return w.wrong ? `${name} often goes in wrong or comes out again.` : `You often make turns for nothing in ${name}.`;
  if (w.why === "many") return `You solve ${name} in ${w.ways} different ways.`;
  return `${name} takes you ${n1(w.used)} turns, ${n1(w.good)} are enough.`;
}
export function weakCounts(w: WeakCase): string {
  const { n, stops, restN, restStops } = w.late;
  switch (w.why) {
    case "late":
      return `You stopped before it ${times(stops)} in ${n}. Before the other cases you stop about ${times(Math.round((10 * restStops) / Math.max(1, restN)))} in 10.`;
    case "wasted":
      return `That was so in ${w.wasted} of the ${w.n} times you had it.${w.usual && w.over <= 0.5 ? " The way you use is a good one." : ""}`;
    case "many":
      return Math.round(w.used) > Math.round(w.good) ? `You had it ${w.n} times and took ${n1(w.used)} turns on average, where ${n1(w.good)} are enough.` : `You had it ${w.n} times.`;
    default:
      return `That is your average from the ${w.n} times you had it${w.ways > 2 ? `, in ${w.ways} different ways` : ""}.`;
  }
}

/** "Your F2L takes 35 turns, good solutions of the same pairs 29." */
export const efficiencyText = (e: Efficiency): string => {
  const [used, good] = [Math.round(e.used), Math.round(e.good)];
  return used > good ? `Your F2L takes ${used} turns. Good solutions of the same pairs take ${good}.` : `Your F2L takes ${used} turns, no more than good solutions do.`;
};
export function trendText(e: Efficiency): string | null {
  if (!e.trend) return null;
  const { diff } = e.trend;
  if (!clearly(e.trend) || Math.abs(diff) < 1) return "No clear change lately.";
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
