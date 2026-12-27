/**
 * How an algorithm goes, over many tries: the average, whether it gets better,
 * and the turn it usually breaks at, with the button that practises just that.
 * One try is never judged here (docs/coach/02-design.md): the clock above says
 * its time, and that is all there is to say about one try.
 */

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { AlgorithmAttempt } from "../../types/algorithm";
import { type Part, isRealPart, partAround, tokensOf, turnNumber } from "../../logic/algDrill/turns";
import type { WeakTurn } from "../../logic/algDrill/weakTurn";
import { StatsChart } from "../StatsChart";
import { SECONDARY } from "../crossTraining/ui";

/** The average is of this many tries, and compared with as many before. */
const LAST = 12;

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const seconds = (ms: number) => (ms / 1000).toFixed(2);
const tries = (n: number) => `${n} ${n === 1 ? "try" : "tries"}`;

/** "1.52 s on average over the last 12 tries, 1.71 s over the 12 before." */
function Average({ times }: { times: readonly AlgorithmAttempt[] }) {
  const recent = times.slice(-LAST);
  const before = times.slice(-2 * LAST, -LAST);
  const wrong = recent.filter((t) => t.hadErrors).length;
  if (times.length < 2) return null; // the clock says it
  const now = seconds(mean(recent.map((t) => t.time * 1000)));
  return (
    <p className="text-[18px] text-gray-300 max-w-[46ch] text-pretty">
      <span className="font-semibold text-white tabular-nums">{now} s</span> on average over the last {tries(recent.length)}
      {before.length === LAST ? `, ${seconds(mean(before.map((t) => t.time * 1000)))} s over the ${LAST} before` : ""}.{" "}
      {wrong === 0 ? "No wrong turn." : `${wrong} with a wrong turn.`}
    </p>
  );
}

/** The turns of a part, the one it is about standing out. */
export function PartTurns({ tokens, part, at }: { tokens: readonly string[]; part: Part; at: number }) {
  return (
    <p className="flex flex-wrap gap-x-3 text-[28px] leading-tight tabular-nums" data-testid="weak-part">
      {tokens.slice(part.from, part.to + 1).map((t, i) =>
        part.from + i === at ? (
          <strong key={i} className="font-semibold text-white underline decoration-2 underline-offset-8" style={{ textDecorationColor: "var(--insight-slow)" }}>
            {t}
          </strong>
        ) : (
          <span key={i} className="text-gray-400">
            {t}
          </span>
        )
      )}
    </p>
  );
}

function Weak({ weak, alg, withSolves, onPart }: Pick<Props, "alg" | "withSolves" | "onPart"> & { weak: WeakTurn }) {
  const solves = withSolves ? ", solves included" : "";
  if (weak.state === "few")
    return <p className="text-[15px] text-gray-400 max-w-[52ch]">{weak.need - weak.have === 1 ? "One more try" : `${weak.need - weak.have} more tries`}, and you see here at which turn it usually goes wrong.</p>;
  if (weak.state === "clear") return <p className="text-[15px] text-gray-400 max-w-[52ch]">In the last {weak.tries} tries no turn stands out as a weak one.</p>;
  if (weak.state === "spread")
    return (
      <p className="text-[18px] text-gray-300 max-w-[46ch] text-pretty">
        {weak.times} of the last {weak.tries} tries went wrong, but not at one turn. Do it slowly enough that none does, then get faster.
      </p>
    );
  const tokens = tokensOf(alg);
  const part = partAround(tokens, weak.at);
  const n = turnNumber(tokens, weak.at);
  return (
    <div className="flex flex-col items-start gap-3" data-testid="weak-turn">
      <p className="text-[18px] text-gray-300 max-w-[46ch] text-pretty">
        <span className="font-semibold text-white">{weak.state === "slip" ? `Turn ${n} is where it goes wrong.` : `You often stop before turn ${n}.`}</span>{" "}
        {weak.state === "stall"
          ? `In ${weak.times} of the last ${tries(weak.tries)}${solves}.`
          : `${weak.times === weak.all ? `All ${weak.all}` : `${weak.times} of the ${weak.all}`} slips in the last ${tries(weak.tries)}${solves}.`}
      </p>
      <PartTurns tokens={tokens} part={part} at={weak.at} />
      {isRealPart(tokens, part) && (
        <button className={SECONDARY} onClick={() => onPart(part)}>
          Practise only these turns
        </button>
      )}
    </div>
  );
}

interface Props {
  /** The drill's tries, oldest first. */
  times: readonly AlgorithmAttempt[];
  alg: string;
  /** Null: the solves are still being read, and would say more. */
  weak: WeakTurn | null;
  /** Tries out of solves are among those the weak turn was found in. */
  withSolves: boolean;
  onPart: (part: Part) => void;
}

export function DrillResults({ times, alg, weak, withSolves, onPart }: Props) {
  const [chart, setChart] = useState(false);
  const charted = useMemo(() => times.map((t) => t.time * 1000), [times]);
  // solves alone may know the turn already
  if (!times.length && weak?.state !== "slip" && weak?.state !== "stall") return null;
  return (
    <div className="flex flex-col gap-6" data-testid="results">
      <Average times={times} />
      {weak && <Weak weak={weak} alg={alg} withSolves={withSolves} onPart={onPart} />}
      {times.length > 1 && <details onToggle={(e) => setChart(e.currentTarget.open)}>
        <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 text-[15px] text-gray-400 hover:text-gray-100 [&::-webkit-details-marker]:hidden">
          <ChevronRight size={16} className="[[open]>summary>&]:rotate-90" aria-hidden />
          All {times.length} tries
        </summary>
        {chart && <StatsChart values={charted} showAo12={false} />}
      </details>}
    </div>
  );
}
