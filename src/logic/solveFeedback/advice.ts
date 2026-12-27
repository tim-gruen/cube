/**
 * Which entry of the one catalogue (logic/practice/howTo) trains each weakness
 * the Solve page names, and which focus set (logic/focusSet/goals) practises it
 * in timed solves. No words of its own: the cue is the catalogue's. `set`
 * null: solves alone do not train it, the entry's exercise does.
 *
 * Pure.
 */

import { howTo, type PracticeRef } from "../practice/howTo";

export interface Advice {
  how: PracticeRef;
  set: string | null;
}

export const ADVICE = {
  cross_wait: { how: { id: "cross-stops" }, set: "cross_flow" },
  first_pair: { how: { id: "first-pair" }, set: "first_pair" },
  f2l_wait: { how: { id: "f2l-pauses" }, set: "f2l_stops" },
  f2l_turn: { how: { id: "f2l-moves" }, set: null },
  oll_look: { how: { id: "oll-before" }, set: "last_layer" },
  pll_look: { how: { id: "pll-see" }, set: "last_layer" },
  alg_stop: { how: { id: "case-slow" }, set: null },
  ll_turn: { how: { id: "case-slow" }, set: null },
  final_auf: { how: { id: "auf-last" }, set: null },
  // what the mistakes were decides (practice/mistakes); this is for when nothing stands out
  mistake: { how: { id: "mistakes-mixed" }, set: null },
} satisfies Record<string, Advice>;

export type Weakness = keyof typeof ADVICE;
export const adviceFor = (w: Weakness): Advice => ADVICE[w];
export const cueOf = (how: PracticeRef): string => howTo(how).cue;
