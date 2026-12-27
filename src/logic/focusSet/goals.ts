/**
 * What a focus set can be about, as data.
 *
 * A MEASURE reads one number (ms) out of a solve's facts, or null when this
 * solve cannot say (a skip, an xcross). A GOAL is a measure to bring under a
 * mark, plus guards: measures that must not get worse meanwhile, so turning
 * slowly to hide a wait does not pass (docs/coach/01-research.md §2.2, §8).
 * A running set stores only measure ids and numbers, so it survives a reload
 * and a new goal is one more entry here, or one handed to `start` by a
 * caller (the coach, a drill) without touching this file.
 *
 * Pure.
 */

import { groupOf } from "../insights/baselines";
import { gapBefore, pairUnits } from "../insights/f2lFlow";
import { CROSS_GAP_MS, GAP_TARGETS, INSIDE_STOP_MS } from "../insights/gapTargets";
import { type Level, LEVEL_MOVES, LEVEL_TARGETS } from "../insights/levels";
import { howTo, type PracticeId } from "../practice/howTo";
import type { CostId } from "../insights/takeaway";
import { type SolveFacts, TURN_ALLOWANCE_MS } from "../insights/types";

/** `f2lStop`: the longest stop in its F2L, before a pair or inside one, as the coach's row has it (services/focusSet adds it); the facts have no single stops inside a pair. */
export type JudgedFacts = SolveFacts & { f2lStop?: number | null };

export interface Measure {
  /** Counted, not timed: "38 turns". */
  unit?: "turns";
  /** As in "Longest wait before a pair 0.8 s". */
  name: string;
  value: (f: JudgedFacts) => number | null;
}

const unit = (f: SolveFacts, id: string) => f.units.find((u) => u.id === id);
const done = (f: SolveFacts, id: string) => {
  const u = unit(f, id);
  return u && u.startMove !== null && u.case?.name !== "skip" ? u : null;
};
const max = (xs: number[]) => (xs.length ? Math.max(...xs) : null);

export const MEASURES = {
  first_pair_gap: {
    name: "Wait before the first pair",
    value: (f) => (pairUnits(f)[0] ? gapBefore(pairUnits(f)[0]) : null),
  },
  pair_gap: {
    name: "Longest wait between two pairs",
    value: (f) => max(pairUnits(f).slice(1).map(gapBefore)),
  },
  f2l_gap: {
    name: "Longest wait before a pair",
    value: (f) => max(pairUnits(f).map(gapBefore)),
  },
  f2l_stop: {
    name: "Longest stop in F2L",
    value: (f) => f.f2lStop ?? null,
  },
  f2l_time: {
    name: "F2L",
    value: (f) => (groupOf(f, "f2l").ok ? groupOf(f, "f2l").totalMs : null),
  },
  cross_wait: {
    name: "Waiting inside the cross",
    value: (f) => (done(f, "cross") ? unit(f, "cross")!.pauseMs : null),
  },
  cross_time: {
    name: "Cross",
    value: (f) => (done(f, "cross") && !unit(f, "cross")!.xcross ? unit(f, "cross")!.totalMs : null),
  },
  cross_and_pair: {
    name: "Cross and first pair",
    value: (f) => (done(f, "cross") && done(f, "f2l-1") ? unit(f, "cross")!.totalMs + unit(f, "f2l-1")!.totalMs : null),
  },
  last_layer_look: {
    name: "Longest wait before OLL or PLL",
    value: (f) => max(["oll", "pll"].flatMap((id) => (done(f, id) ? [gapBefore(unit(f, id)!)] : []))),
  },
  solve_time: { name: "Solve", value: (f) => f.timeMs },
  // only blocks of the plan ask for these, and those are judged by the coach's own row (coach/progress)
  f2l_inside: { name: "Stop inside a pair", value: () => null },
  f2l_turns: { name: "F2L", unit: "turns", value: () => null },
  mistakes: { name: "Mistakes", value: (f) => f.budget.mistakesMs },
} satisfies Record<string, Measure>;

export type MeasureId = keyof typeof MEASURES;

export interface FocusGoal {
  id: string;
  /** What the button starts: "Start 8 solves {button}". */
  button: string;
  /** The goal as a sentence; {mark} is the first rule's mark. */
  title: string;
  /** The next set's mark, said after a set: "Next set: {next}". */
  next: string;
  /** The one thing to think of, shown while planning. */
  cue: string;
  /** What must come under its mark. */
  measure: MeasureId;
  /** What must not get worse than the solver's own recent slow ones. */
  guards: MeasureId[];
  /** The takeaway topics that are about this goal (its advice after a miss). */
  costs: CostId[];
  /** The Session focus levers (insights/trends) it works on. */
  levers: string[];
  /** Tightening stops here. */
  target: (level: Level) => number;
}

/** What to think of is said by the one catalogue. */
const cue = (id: PracticeId) => howTo({ id }).cue;
const over = (gap: number) => Math.max(0, gap - TURN_ALLOWANCE_MS);

/** The goals the Solve page offers; order is the one used when nothing stands out. */
export const GOALS: readonly FocusGoal[] = [
  {
    id: "f2l_stops",
    button: "without long stops in F2L",
    title: "No stop over {mark} in F2L",
    next: "no stop over {mark} in F2L",
    cue: cue("f2l-pauses"),
    measure: "f2l_stop",
    guards: ["f2l_time"],
    costs: ["pair_gap", "first_pair", "pair_stop"],
    levers: ["f2l_between", "f2l_inside", "rotation"],
    // a shorter gap inside a pair is not counted as a stop, so no shorter one may be asked before it either
    target: (l) => Math.max(INSIDE_STOP_MS, GAP_TARGETS[l].first),
  },
  {
    id: "first_pair",
    button: "with the first pair planned",
    title: "First pair within {mark} of the cross",
    next: "the first pair within {mark} of the cross",
    cue: cue("first-pair"),
    measure: "first_pair_gap",
    guards: ["cross_and_pair"],
    costs: ["first_pair"],
    levers: [],
    target: (l) => GAP_TARGETS[l].first,
  },
  {
    id: "cross_flow",
    button: "with the cross in one go",
    title: "At most {mark} of waiting inside the cross",
    next: "at most {mark} of waiting inside the cross",
    cue: cue("cross-stops"),
    measure: "cross_wait",
    guards: ["cross_time"],
    costs: ["cross_wait", "cross_moves"],
    levers: ["cross"],
    target: () => over(CROSS_GAP_MS),
  },
  {
    id: "last_layer",
    button: "with OLL and PLL seen early",
    title: "OLL and PLL each seen within {mark}",
    next: "OLL and PLL each seen within {mark}",
    cue: cue("oll-before"),
    measure: "last_layer_look",
    guards: [],
    costs: ["oll_look", "pll_look"],
    levers: ["oll_recog", "pll_recog"],
    target: (l) => GAP_TARGETS[l].pll,
  },
];

/** What F2L sets were about until 27 December 2026: a stop inside a pair passed. Kept for sets, marks and plans of before; a new set is about GOALS[0]. */
const FLOW: FocusGoal = {
  ...GOALS[0],
  id: "f2l_flow",
  button: "without long waits in F2L",
  title: "No wait over {mark} before a pair",
  next: "no wait over {mark} before a pair",
  measure: "f2l_gap",
  costs: ["pair_gap", "first_pair"],
  target: (l) => GAP_TARGETS[l].first,
};
/** The goal a new set has instead of an old one. */
export const goalNow = (g: FocusGoal): FocusGoal => (g.id === FLOW.id ? GOALS[0] : g);

/** Only as a block of the coach's plan: it has no mark to tighten, so the Solve page does not offer it. */
const CLEAN: FocusGoal = {
  id: "clean",
  button: "without a mistake",
  title: "No turn taken back, no wrong pair, no wrong algorithm",
  next: "no mistake",
  cue: cue("mistakes-mixed"),
  measure: "mistakes",
  guards: [],
  costs: ["mistake"],
  levers: [],
  target: () => 0,
};

/** The plan's as well: slow solves while finding pairs is new, and F2L in fewer turns. */
const INSIDE: FocusGoal = {
  id: "f2l_inside",
  button: "without a stop inside a pair",
  title: "No stop inside a pair",
  next: "no stop inside a pair",
  cue: cue("find-first"),
  measure: "f2l_inside",
  guards: [],
  costs: [],
  levers: [],
  target: () => 0,
};
const TURNS: FocusGoal = {
  id: "f2l_turns",
  button: "with fewer turns in F2L",
  title: "F2L in {mark} or fewer",
  next: "F2L in {mark} or fewer",
  cue: cue("f2l-moves"),
  measure: "f2l_turns",
  guards: [],
  costs: [],
  levers: [],
  target: (l) => LEVEL_MOVES[l].f2l,
};

export const goalById = (id: string): FocusGoal | null => [...GOALS, FLOW, CLEAN, INSIDE, TURNS].find((g) => g.id === id) ?? null;

/** What a guard may take at a level, when there is no history to take it from. */
export function guardTarget(m: MeasureId, level: Level): number | null {
  const L = LEVEL_TARGETS[level];
  return m === "f2l_time" ? L.f2l : m === "cross_time" ? L.cross : m === "cross_and_pair" ? L.cross + L.f2l / 4 + 300 : m === "solve_time" ? level * 1000 : null;
}
