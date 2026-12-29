/**
 * Solves for the cross on the Solve page: the line that says it is on, with the
 * length and the one click back, and what the last ones were like. The tally
 * stands where the averages are otherwise: these solves are in none of them.
 */

import { memo, useMemo } from "react";
import type { Face } from "@wodzik/cubecore/core";
import { LENGTH_CHOICES, type LengthChoice, choiceText, crossTally } from "../../logic/crossTraining/crossSolves";
import { formatTime } from "../../logic/statistics";
import { setCrossSolves } from "../../services/crossSolves";
import { getSolves } from "../../services/solveStore";
import type { SolveRecord } from "../../types/solve";

export function CrossSolvesBar({ length }: { length: LengthChoice }) {
  return (
    <div role="group" aria-label="Solves for the cross" className="flex items-center gap-1 rounded-lg bg-white/[0.06] pl-3 text-[15px] text-gray-300 max-sm:order-last max-sm:w-full">
      <label className="flex items-center gap-2 whitespace-nowrap">
        Cross:
        <select
          aria-label="How long the cross is"
          value={length}
          onChange={(e) => setCrossSolves({ length: e.target.value as LengthChoice })}
          className="h-10 cursor-pointer rounded-lg bg-transparent px-1 font-semibold text-gray-100"
        >
          {LENGTH_CHOICES.map((c) => (
            <option key={c} value={c}>
              {choiceText(c)}
            </option>
          ))}
        </select>
      </label>
      <button onClick={() => setCrossSolves({ on: false })} className="h-10 rounded-lg px-3 whitespace-nowrap text-gray-400 hover:bg-white/[0.06] hover:text-white max-sm:ml-auto">
        Back to normal solves
      </button>
    </div>
  );
}

const s1 = (ms: number | null) => (ms === null ? "–" : `${(ms / 1000).toFixed(1)} s`);
const num = "py-1 pl-3 text-right font-semibold text-gray-100";

/** `solves`: of this session, only so that it is counted again after each. The tally goes over all sessions. */
export const CrossSolvesTally = memo(function CrossSolvesTally({ face, solves }: { face: Face; solves: readonly SolveRecord[] }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const t = useMemo(() => crossTally(getSolves(), face), [face, solves]);
  if (!t) return <p data-now="hint" className="max-w-[24rem] text-[18px] leading-snug text-pretty text-gray-400">Do the scramble, then plan the cross and your first pair for as long as you like. Solve it to the end. These solves stay out of your averages.</p>;
  return (
    <section aria-label="Your solves for the cross" data-now="averages" className="flex flex-col gap-3 text-[15px] text-gray-400 tabular-nums">
      <h2 className="text-[18px] font-semibold text-gray-100">{t.n === 1 ? "Your first solve for the cross" : `Your last ${t.n} solves for the cross`}</h2>
      {t.read > 0 && (
        <p className="text-[15px] leading-snug text-gray-300">
          {t.flowing} of {t.read} {t.read === 1 ? "cross" : "crosses"} without a stop.{t.planMs !== null && ` You plan for about ${Math.max(1, Math.round(t.planMs / 1000))} s.`}
        </p>
      )}
      <table className="w-full max-w-[24rem] border-collapse">
        <thead>
          <tr className="border-b border-white/10 text-right text-[13px]">
            <th className="py-1 text-left font-medium">Cross</th>
            <th className="py-1 pl-3 font-medium">Solves</th>
            <th className="py-1 pl-3 font-medium">Extra turns</th>
            <th className="py-1 pl-3 font-medium">Before pair</th>
            <th className="py-1 pl-3 font-medium">Time</th>
          </tr>
        </thead>
        <tbody>
          {t.lengths.map((l) => (
            <tr key={l.length}>
              <th className="py-1 text-left font-medium">{l.length}</th>
              <td className="py-1 pl-3 text-right">{l.n}</td>
              <td className={num}>{l.over === null ? "–" : l.over.toFixed(1)}</td>
              <td className={num}>{s1(l.waitMs)}</td>
              <td className={num}>{formatTime(l.timeMs / 1000)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
});
