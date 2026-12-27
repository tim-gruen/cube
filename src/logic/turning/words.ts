/** What was found about the user's own turning, in sentences: the coach, the drill and the plan say it the same way. Pure. */

import type { PracticeRef } from "../practice/howTo";
import type { SlowSequence, TurnSpeed } from "../turnSpeed";

const s2 = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

export function slowTitle(s: SlowSequence): string {
  const seq = s.sequence.join(" ");
  if (s.kind === "double") return `Your ${seq} is two turns instead of one: the second half takes ${s2(s.measuredMs)}, a whole turn usually ${s2(s.expectedMs)}.`;
  if (s.kind === "turn") return `Your ${seq} comes late whatever turn is before it: after ${s2(s.measuredMs)}, where ${s2(s.expectedMs)} would fit your other turns.`;
  return `You turn ${seq} slowly: ${s2(s.measuredMs)}, where ${s2(s.expectedMs)} would fit your other turns.`;
}

export function slowEvidence(s: SlowSequence, r: Pick<TurnSpeed, "used">): string[] {
  return [
    `It came up ${s.samples} times in ${r.used} solves and drills, ${s.lastLayer} of them in OLL and PLL, where there is nothing left to look for.`,
    "It may be your fingers. It may also be a sequence that is slower for everybody than assumed here.",
  ];
}

export const slowRef = (s: SlowSequence): PracticeRef => ({ id: "slow-turns", sequence: s.sequence, within: s.within, ...(s.kind !== "sequence" && { turns: s.kind }) });
