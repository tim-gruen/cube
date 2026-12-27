/** After a try: passed or not, one fact, what to do in the next one, and the try as a line. */

import { Check, X } from "lucide-react";
import type { Verdict } from "../../logic/lookahead/judge";
import { fact, headline, lineParts } from "../../logic/lookahead/words";
import { SolveLine } from "../SolveLine";
import { stageGroupShades } from "../stageGroups";

export function Result({ verdict: v, next }: { verdict: Verdict; next: string | null }) {
  const Icon = v.passed ? Check : X;
  const parts = lineParts(v, stageGroupShades("F2L"));
  return (
    <section className="flex flex-col gap-4" aria-live="polite">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h2 className="flex items-center gap-3 text-[28px] font-semibold leading-tight text-white">
          {!v.asked.length && <Icon size={28} strokeWidth={2.5} className="shrink-0" aria-hidden />}
          {headline(v)}
        </h2>
        <p className="text-[22px] leading-snug tabular-nums text-gray-200">{fact(v)}</p>
      </div>
      {next && <p className="max-w-prose text-[22px] font-semibold leading-snug text-gray-100">{next}</p>}
      <SolveLine parts={parts} goalMs={v.limitMs ?? undefined} height={36} description={v.limitMs === null ? `F2L in ${v.turns} turns.` : `F2L in ${(v.timeMs / 1000).toFixed(2)} s, the beat allows ${(v.limitMs / 1000).toFixed(2)} s.`} />
    </section>
  );
}
