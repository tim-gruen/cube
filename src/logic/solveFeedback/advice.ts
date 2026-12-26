/**
 * What to do about each weakness the Solve page names, under a stable key and
 * only here. This is the one place to connect another catalogue of steps and
 * drills to: everything shown goes through `adviceFor`.
 *
 * The test for every cue is "how do I do that?". So it is something to do or
 * to look at at a certain moment, never the goal over again ("make fewer
 * mistakes"). `set` is the focus set (logic/focusSet/goals) that practises it,
 * offered as the button below.
 *
 * Pure.
 */

export interface Advice {
  cue: string;
  set: string | null;
}

export const ADVICE = {
  cross_wait: { cue: "Before you start, go through the whole cross once in your head, to its last turn.", set: "cross_flow" },
  first_pair: { cue: "In inspection, choose the first pair too and watch its two pieces during the last turns of the cross.", set: "first_pair" },
  f2l_wait: { cue: "Once a pair is lined up to go in, stop watching it and find the next corner.", set: "f2l_flow" },
  f2l_turn: { cue: "Open the full analysis of a solve and try the shorter way it shows for the pair with the most turns.", set: null },
  oll_look: { cue: "Look at the top while the last pair goes in, not after it.", set: "last_layer" },
  pll_look: { cue: "As the OLL ends, look at the two sides facing you and compare their stickers before you turn the top.", set: "last_layer" },
  alg_stop: { cue: "After a solve with such a stop, do that algorithm five times, slowly enough that you never stop.", set: null },
  ll_turn: { cue: "When an OLL or PLL does not run through, do that algorithm five times slowly before you scramble again.", set: null },
  final_auf: { cue: "Pick one corner as you recognise the PLL and follow it. Where it lands tells you the last turn.", set: null },
  mistake_undo: { cue: "Most were a turn you took back. Do not start a step until you know its first three turns.", set: null },
  mistake_pair: { cue: "Most were a pair that went in wrong. Before you insert, match its two colours with the centres beside the slot.", set: null },
  mistake_alg: { cue: "Most were inside an OLL or PLL. After a solve like that, do the algorithm five times slowly before you scramble again.", set: null },
  mistake_mixed: { cue: "They were of different kinds. Turn the next solves at three quarters of your speed and read under each time what went wrong.", set: null },
  mistake_auf: { cue: "Most were the top turned back and forth. Keep it still until you have named the case, then turn it once.", set: null },
} satisfies Record<string, Advice>;

export type Weakness = keyof typeof ADVICE;
export const adviceFor = (w: Weakness): Advice => ADVICE[w];
