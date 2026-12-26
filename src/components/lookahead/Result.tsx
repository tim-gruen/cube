/** After a try: passed or not, one fact, and the try as a line. What it means is said after a set (Patterns). */

import { Check, X } from "lucide-react";
import type { Verdict } from "../../logic/lookahead/judge";
import { fact, headline, lineParts } from "../../logic/lookahead/words";
import { SolveLine } from "../SolveLine";
import { stageGroupShades } from "../stageGroups";

export function Result({ verdict: v }: { verdict: Verdict }) {
  const Icon = v.passed ? Check : X;
  return (
    <section className="flex flex-col gap-4" aria-live="polite">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h2 className="flex items-center gap-3 text-[28px] font-semibold leading-tight text-white">
          <Icon size={28} strokeWidth={2.5} className="shrink-0" aria-hidden />
          {headline(v)}
        </h2>
        <p className="text-[22px] leading-snug tabular-nums text-gray-200">{fact(v)}</p>
      </div>
      <SolveLine parts={lineParts(v, stageGroupShades("F2L"))} goalMs={v.limitMs} height={36} description={`F2L in ${(v.timeMs / 1000).toFixed(2)} s, the beat allows ${(v.limitMs / 1000).toFixed(2)} s.`} />
    </section>
  );
}
