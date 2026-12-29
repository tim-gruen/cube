/**
 * How an algorithm goes, over many tries: the average, whether it gets better,
 * and the turn it usually breaks at, or else the one it is slow at, with the
 * button that practises just that.
 * One try is never judged here (docs/coach/02-design.md): the clock above says
 * its time, and that is all there is to say about one try.
 */

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { AlgorithmAttempt } from "../../types/algorithm";
import { type Part, partAround, tokensOf, turnNumber } from "../../logic/algDrill/turns";
import { type SlowTurn, saysWrong, toPractise } from "../../logic/algDrill/slowTurn";
import { slipWords } from "../../logic/insights/slipWords";
import type { WeakTurn } from "../../logic/algDrill/weakTurn";
import { SolveLine } from "../SolveLine";
import { StatsChart } from "../StatsChart";
import { NextButton } from "../practice/NextButton";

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

/** "Turn 4 is where it goes wrong. In your solves you turned U R U' R' there. It is R U R' U'." */
function SlipPlace({ weak, n }: { weak: Extract<WeakTurn, { state: "slip" | "stall" }>; n: number }) {
  return <>{`Turn ${n} is where it goes wrong.${weak.wrong ? ` In your solves ${slipWords(weak.wrong, "there")}.` : ""}`}</>;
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

function Weak({ weak, alg, withSolves }: Pick<Props, "alg" | "withSolves"> & { weak: WeakTurn }) {
  const solves = withSolves ? ", solves included" : "";
  if (weak.state === "few" || weak.state === "clear") return null; // nothing goes wrong: where it is slow is what there is to say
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
        <span className="font-semibold text-white">{weak.state === "slip" ? <SlipPlace weak={weak} n={n} /> : `You often stop before turn ${n}.`}</span>{" "}
        {weak.state === "stall"
          ? `In ${weak.times} of the last ${tries(weak.tries)}${solves}.`
          : `${weak.times === weak.all ? `All ${weak.all}` : `${weak.times} of the ${weak.all}`} slips in the last ${tries(weak.tries)}${solves}.`}
      </p>
      <PartTurns tokens={tokens} part={part} at={weak.at} />
    </div>
  );
}

/** The algorithm as time: every turn as long as it usually takes, what is over an even turn left empty. */
function Slow({ slow, alg }: Pick<Props, "alg"> & { slow: SlowTurn }) {
  if (slow.state === "few") {
    const more = slow.need - slow.have;
    return <p className="text-[15px] text-gray-400 max-w-[52ch]">{more === 1 ? "One more try" : `${more} more tries`} without a mistake, and you see here at which turn you are slow.</p>;
  }
  const tokens = tokensOf(alg);
  const n = slow.state === "slow" ? turnNumber(tokens, slow.at) : 0;
  let at = 0;
  const parts = slow.gaps.flatMap((ms, i) => {
    if (!ms) return [];
    const start = at;
    at += ms;
    const isSlow = slow.state === "slow" && i === slow.at;
    const turnFrom = isSlow ? at - Math.min(ms, slow.usualMs) : start;
    return [
      ...(isSlow ? [{ from: start, to: turnFrom, label: `${seconds(ms)} s` }] : []),
      { from: turnFrom, to: at, colour: isSlow ? "var(--insight-slow)" : "#6b7280" },
    ];
  });
  const line = <SolveLine className="max-w-xl" height={24} parts={parts} description={slow.state === "slow" ? `Turn ${n} takes ${seconds(slow.gaps[slow.at])} s, a usual one ${seconds(slow.usualMs)} s` : `Every turn takes about ${seconds(slow.usualMs)} s`} />;
  if (slow.state === "even")
    return (
      <div className="flex flex-col gap-3" data-testid="slow-turn" data-state="even">
        {line}
        <p className="text-[18px] text-gray-300 max-w-[46ch] text-pretty">
          <span className="font-semibold text-white">Even all the way through.</span> Now only faster.
        </p>
      </div>
    );
  const part = partAround(tokens, slow.at);
  return (
    <div className="flex flex-col items-start gap-3" data-testid="slow-turn" data-state="slow">
      <div className="w-full">{line}</div>
      <p className="text-[18px] text-gray-300 max-w-[46ch] text-pretty">
        <span className="font-semibold text-white">
          You are slow at turn {n}, {tokens[slow.at]}.
        </span>{" "}
        It takes {seconds(slow.gaps[slow.at])} s, your other turns take {seconds(slow.usualMs)} s. That is the usual time in the last {slow.tries} tries without a mistake.
      </p>
      <PartTurns tokens={tokens} part={part} at={slow.at} />
    </div>
  );
}

interface Props {
  /** The drill's tries, oldest first. */
  times: readonly AlgorithmAttempt[];
  alg: string;
  /** Null: the solves are still being read, and would say more. */
  weak: WeakTurn | null;
  /** The turn that is slow while nothing goes wrong. */
  slow: SlowTurn;
  /** Tries out of solves are among those the weak turn was found in. */
  withSolves: boolean;
  onPart: (part: Part, at: number) => void;
  /** The face four turns of which do what the button says; none: no cube. */
  bottom?: string;
  /** In a block of the coach: only the turn it breaks or is slow at. */
  bare?: boolean;
}

export function DrillResults({ times, alg, weak, slow, withSolves, onPart, bottom, bare = false }: Props) {
  const [chart, setChart] = useState(false);
  const charted = useMemo(() => times.map((t) => t.time * 1000), [times]);
  // solves alone may know the turn already
  if (!times.length && weak?.state !== "slip" && weak?.state !== "stall" && slow.state !== "slow") return null;
  const tokens = tokensOf(alg);
  const offer = toPractise(tokens, weak, slow);
  const button = offer && <NextButton label="Practise only these turns" onClick={() => onPart(offer.part, offer.at)} bottom={bottom ?? null} />;
  if (bare) {
    if (!offer) return null;
    const n = turnNumber(tokens, offer.at);
    return (
      <div className="flex flex-col items-start gap-4" data-testid="results">
        <p className="text-[22px] leading-snug text-gray-100">{weak?.state === "slip" ? <SlipPlace weak={weak} n={n} /> : weak?.state === "stall" && weak.at === offer.at ? `You often stop before turn ${n}.` : `You are slow at turn ${n}, ${tokens[offer.at]}.`}</p>
        {button}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6" data-testid="results">
      <Average times={times} />
      <div className="flex flex-col items-start gap-3 empty:hidden">
        {weak && (saysWrong(weak, slow) ? <Weak weak={weak} alg={alg} withSolves={withSolves} /> : <Slow slow={slow} alg={alg} />)}
        {button}
      </div>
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
