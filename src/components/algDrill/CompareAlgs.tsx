/** "Is another algorithm faster for you?": choosing one, the round, and what came out (logic/algDrill/compare). */

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { AlgorithmVariant } from "../../types/algorithm";
import { KNOWN_AFTER, ROUND, type Verdict, othersOf, verdictOf, whoseTurn } from "../../logic/algDrill/compare";
import { QUIET, SECONDARY } from "../crossTraining/ui";

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
/** Sources: docs/coach/06, recommendation 10. The numbers are rules of thumb. */
const HOW = [
  "Practise the other one first, about twenty times, until you do not read it any more.",
  "Then do both in turn, five times each, held the same way. The average counts, not the best.",
  "Do it again after a few days. A new one is slow at first.",
];
const FIRST = 4;
const MORE = 10;

function headline(v: Verdict): string {
  const by = seconds(Math.abs(v.diffMs));
  if (v.state === "other") return `The other one is ${by} faster for you`;
  if (v.state === "mine") return `Yours is ${by} faster`;
  return v.state === "same" ? "No clear difference" : "One day done";
}
function advice(v: Verdict, known: boolean): string {
  if (v.state === "day") return "Do it again in a few days. One day says little, and a new one is slow at first.";
  if (v.state === "other") return "On both days together. Changing takes a while: at first you mix the two up.";
  return known ? "Keep the one you have." : "Keep the one you have for now. The other one is still new to you and may get faster.";
}

interface PairProps {
  mine: AlgorithmVariant;
  other: AlgorithmVariant;
}

function Averages({ mine, other, v }: PairProps & { v: Verdict }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-[18px]">
      {([["Yours", v.mine, mine], ["The other", v.other, other]] as const).map(([label, side, variant]) => (
        <div key={label} className="contents">
          <dt className="text-gray-300">{label}</dt>
          <dd>
            <span className="font-semibold text-white tabular-nums">{seconds(side.ms)}</span>
            <span className="text-gray-300">
              {" "}
              on average over {side.tries}
              {side.wrong ? `, ${side.wrong} more with a mistake` : ""}
            </span>
            <span className="block text-[15px] text-gray-400">{variant.alg}</span>
          </dd>
        </div>
      ))}
      <dd className="col-span-2 text-[15px] text-gray-400">The fastest and the slowest fifth are left out.</dd>
    </dl>
  );
}

/** While it runs: whose turn it is. After it: what came out. */
export function CompareRound({ mine, other, clean, wrong, onUse, onEnd }: PairProps & { clean: number; wrong: boolean; onUse: () => void; onEnd: () => void }) {
  const turn = whoseTurn(clean);
  const v = useMemo(() => (turn ? null : verdictOf(mine, other)), [turn, mine, other]);
  if (turn)
    return (
      <div className="flex flex-col items-start gap-3" data-testid="compare" data-turn={turn}>
        <p className="text-[40px] font-semibold leading-tight">{turn === "mine" ? "Your algorithm" : "The other one"}</p>
        <p className="text-[22px] max-w-[36ch] text-pretty text-gray-200">
          {wrong ? "That had a wrong turn. The same one again." : clean === 0 ? "Five times each, in turn. Hold the cube as in a solve and do both as fast as you do them without a mistake." : `${clean} of ${ROUND} done.`}
        </p>
        <button className={`${QUIET} -ml-3`} onClick={onEnd}>
          Stop comparing
        </button>
      </div>
    );
  if (!v) return null;
  return (
    <div className="flex flex-col items-start gap-5" data-testid="compared" data-state={v.state}>
      <div>
        <p className="text-[40px] font-semibold leading-tight max-w-[20ch] text-balance">{headline(v)}</p>
        <p className="mt-2 text-[18px] max-w-[46ch] text-pretty text-gray-300">{advice(v, other.times.length >= KNOWN_AFTER)}</p>
      </div>
      <Averages mine={mine} other={other} v={v} />
      <div className="flex flex-wrap gap-2">
        {v.state === "other" && (
          <button className={SECONDARY} onClick={onUse}>
            Use the other one from now on
          </button>
        )}
        <button className={SECONDARY} onClick={onEnd}>
          {v.state === "other" ? "Keep mine" : "Go on with mine"}
        </button>
      </div>
    </div>
  );
}

interface ChooserProps {
  variants: readonly AlgorithmVariant[];
  mine: AlgorithmVariant;
  onCompare: (id: string) => void;
  onPractise: (id: string) => void;
}

/** Closed at first. */
export function CompareChooser({ variants, mine, onCompare, onPractise }: ChooserProps) {
  const [shown, setShown] = useState(false);
  const [many, setMany] = useState(FIRST);
  const others = useMemo(() => (shown ? othersOf(variants, mine.id) : []), [shown, variants, mine.id]);
  return (
    <details onToggle={(e) => setShown(e.currentTarget.open)} data-testid="compare-choose">
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 text-[15px] text-gray-400 hover:text-gray-100 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={16} className="[[open]>summary>&]:rotate-90" aria-hidden />
        Is another algorithm faster for you?
      </summary>
      {shown && (
        <div className="flex max-w-xl flex-col gap-5 pb-2 pt-1">
          <ol className="list-decimal pl-5 text-[18px] text-gray-300">
            {HOW.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <ul className="flex flex-col gap-5">
            {others.slice(0, many).map((o) => {
              const v = verdictOf(mine, o);
              const known = o.times.length >= KNOWN_AFTER;
              return (
                <li key={o.id} className="flex flex-col items-start gap-1">
                  <span className="text-[18px] text-gray-100">{o.alg}</span>
                  <span className="text-[15px] text-gray-400 tabular-nums">
                    {v ? `${headline(v)}. Yours ${seconds(v.mine.ms)}, this one ${seconds(v.other.ms)}.` : o.times.length ? `Done ${o.times.length} ${o.times.length === 1 ? "time" : "times"} so far.` : "Not done yet."}
                  </span>
                  <span className="flex flex-wrap gap-2">
                    {!known && (
                      <button className={SECONDARY} onClick={() => onPractise(o.id)}>
                        Practise it first
                      </button>
                    )}
                    <button className={known ? SECONDARY : QUIET} onClick={() => onCompare(o.id)}>
                      {v ? "Compare again" : "Compare"}
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          {others.length > many && (
            <button className={`${QUIET} -ml-3 self-start`} onClick={() => setMany((n) => n + MORE)}>
              Show more
            </button>
          )}
        </div>
      )}
    </details>
  );
}
