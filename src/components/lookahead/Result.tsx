/** After a try: one line, the try as a line with its stops, and what comes next. */

import { Check, X } from "lucide-react";
import type { Verdict } from "../../logic/lookahead/judge";
import type { PaceState } from "../../logic/lookahead/pace";
import { headline, lineParts, paceText, reason, sec } from "../../logic/lookahead/words";
import { SolveLine } from "../SolveLine";
import { stageGroupShades } from "../stageGroups";

export interface Tried {
  verdict: Verdict;
  usualTurns: number;
  before: PaceState;
  now: PaceState;
}

export function Result({ tried }: { tried: Tried }) {
  const { verdict: v } = tried;
  const Icon = v.passed ? Check : X;
  const why = reason(v);
  const pace = paceText(tried.before, tried.now);
  return (
    <section className="flex flex-col gap-4" aria-live="polite">
      <h2 className="flex max-w-3xl items-start gap-3 text-[28px] font-semibold leading-tight tabular-nums text-white">
        <Icon size={28} strokeWidth={2.5} className="mt-1 shrink-0" aria-hidden />
        {headline(v, tried.usualTurns)}
      </h2>
      <SolveLine parts={lineParts(v, stageGroupShades("F2L"))} goalMs={v.limitMs} height={44} description={`F2L in ${(v.timeMs / 1000).toFixed(2)} s, the beat allows ${(v.limitMs / 1000).toFixed(2)} s.`} />
      <p className="max-w-prose text-[22px] leading-snug tabular-nums text-gray-300">
        {why} {!v.passed && `The F2L took ${sec(v.timeMs)}.`} {pace}
      </p>
    </section>
  );
}
