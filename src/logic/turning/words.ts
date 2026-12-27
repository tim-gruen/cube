/** What was found about the user's own turning, in sentences: the coach, the drill and the plan say it the same way. Pure. */

import type { Finding } from "../coach/findings";
import { type PracticeRef, skillOf } from "../practice/howTo";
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

/** As few as somebody can work on. */
const MOST = 3;
const PART = { pair: "f2l_turn", oll: "oll_exec", pll: "pll_exec" } as const;
/** The dearest slow sequences as findings of the coach; what costs next to nothing turnSpeed has left out. */
export function turningFindings(report: TurnSpeed | null): Finding[] {
  if (!report) return [];
  return report.slow
    .slice(0, MOST)
    .map((s) => {
      const how = slowRef(s);
      return {
        id: `fingers:${s.kind}:${s.sequence.join(" ")}`,
        part: PART[s.stage],
        title: slowTitle(s),
        how,
        effectMs: s.costPerSolveMs,
        n: s.samples,
        of: "times seen",
        // what turnSpeed asks for at least (MIN_Z), after its correction for all it looks at
        p: 0.001,
        sure: s.z >= 6 ? "clear" : "likely",
        evidence: slowEvidence(s, report),
        skill: skillOf(how),
      };
    });
}
