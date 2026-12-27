/**
 * An F2L of the drill that just ended: the number the block judges, large, and
 * whether it passed. Then one fact about it. When a pair is worth working on,
 * that comes by itself instead (Lesson); here it is a button.
 */

import { HERO } from "../practice/layout";
import { Check, X } from "lucide-react";
import type { F2lResultText } from "../../logic/f2lDrills/words";
import { QUIET } from "../crossTraining/ui";
import { ANOTHER, NextButton, SAME } from "../practice/NextButton";
import { Named } from "../practice/Named";

function Verdict({ result, size }: { result: F2lResultText; size: number }) {
  if (result.passed === null) return null;
  const Mark = result.passed ? Check : X;
  return <Mark size={size} strokeWidth={3} className="shrink-0" style={{ color: result.passed ? "var(--insight-fast)" : "var(--insight-slow)" }} aria-hidden />;
}

/** Over a lesson: the same in one line. */
export function ResultLine({ result }: { result: F2lResultText }) {
  return (
    <p className="flex items-center gap-2 text-[22px] text-gray-200" data-testid="result-line">
      <Verdict result={result} size={24} />
      <span>
        <strong className="font-semibold text-white tabular-nums">{result.big}.</strong> <Named>{result.why}</Named>
      </span>
    </p>
  );
}

interface F2lResultProps {
  result: F2lResultText;
  fact: string | null;
  /** What the tries of the block have in common, now and then. */
  trend?: string | null;
  /** Its button is shown (not after the last one of a block, whose way back is the button then). */
  button?: boolean;
  /** In a block of the coach: the result, one sentence, one button. */
  bare?: boolean;
  onPractise?: () => void;
  onRetry?: () => void;
  /** The same scramble is there again by itself: another one instead of it. */
  onOther?: () => void;
  /** The side four turns of which do what the button says; null: not now. */
  bottom: string | null;
  onReplay?: () => void;
}
export function F2lResult({ result, fact, trend, button = true, bare = false, onPractise, onRetry, onOther, bottom, onReplay }: F2lResultProps) {
  const next = onOther ?? onRetry;
  const more = !bare && (onPractise || onReplay) && (
    <div className="flex flex-wrap items-center gap-x-1">
      {onPractise && (
        <button onClick={onPractise} className={QUIET}>
          Practise that pair
        </button>
      )}
      {onReplay && (
        <button className={QUIET} onClick={onReplay}>
          Look at it again
        </button>
      )}
    </div>
  );
  return (
    <section aria-label="Last F2L" data-testid="summary" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        <p className={`${HERO} text-white`} data-testid="judged" data-now="result">
          {result.big}
        </p>
        <div className="min-w-0 max-sm:w-full sm:flex-1 sm:basis-64">
          <h2 className="flex items-center gap-2 text-[28px] font-semibold leading-tight text-white" data-testid="verdict" data-now="verdict">
            <Verdict result={result} size={28} />
            <Named>{result.why}</Named>
          </h2>
          {fact && (
            <p className="mt-1 max-w-[52ch] text-[22px] leading-snug text-gray-200" data-testid="fact" data-now="fact">
              <Named>{fact}</Named>
            </p>
          )}
          {trend && (
            <p className="mt-3 max-w-[52ch] text-[22px] leading-snug text-gray-200" data-testid="trend" data-now="fact">
              <Named>{trend}</Named>
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-col items-start gap-2" data-testid="actions">
        {button && next ? <NextButton label={onOther ? ANOTHER : SAME} onClick={next} bottom={bottom}>{more}</NextButton> : more}
      </div>
    </section>
  );
}
