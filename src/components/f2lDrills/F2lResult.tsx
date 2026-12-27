/**
 * An F2L of the drill that just ended: the number the block judges, large, and
 * whether it passed. Then one fact about it. When a pair is worth working on,
 * that comes by itself instead (Lesson); here it is a button.
 */

import { Check, X } from "lucide-react";
import type { F2lResultText } from "../../logic/f2lDrills/words";
import { PRIMARY, QUIET, SECONDARY } from "../crossTraining/ui";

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
        <strong className="font-semibold text-white tabular-nums">{result.big}.</strong> {result.why}
      </span>
    </p>
  );
}

interface F2lResultProps {
  result: F2lResultText;
  fact: string | null;
  /** The page's main button is this one's. */
  main: boolean;
  onPractise?: () => void;
  onRetry?: () => void;
  /** The same scramble comes next by itself: another one instead of it. */
  onOther?: () => void;
  retryHint?: string;
  onReplay?: () => void;
}
export function F2lResult({ result, fact, main, onPractise, onRetry, onOther, retryHint, onReplay }: F2lResultProps) {
  return (
    <section aria-label="Last F2L" data-testid="summary" className="flex flex-col gap-6">
      <div>
        <p className="time-hero text-[72px] sm:text-[104px] text-white" data-testid="judged">
          {result.big}
        </p>
        <h2 className="mt-5 flex items-center gap-2 text-[28px] font-semibold leading-tight text-white" data-testid="verdict">
          <Verdict result={result} size={28} />
          {result.why}
        </h2>
        {fact && (
          <p className="mt-1 max-w-[36ch] text-[22px] leading-snug text-gray-200" data-testid="fact">
            {fact}
          </p>
        )}
        {onOther && <p className="mt-3 text-[22px] font-semibold leading-snug text-white">Same scramble again.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3" data-testid="actions">
        {onPractise && (
          <button onClick={onPractise} className={main ? PRIMARY : `${SECONDARY} h-12! px-6!`}>
            Practise that pair
          </button>
        )}
        {onOther ? (
          <button onClick={onOther} className={`${SECONDARY} h-12! px-6!`}>
            Another one instead
          </button>
        ) : onRetry && (
          <button onClick={onRetry} className={main && !onPractise ? PRIMARY : `${SECONDARY} h-12! px-6!`}>
            Try this one again
          </button>
        )}
        {(onOther || onRetry) && retryHint && <p className="text-[15px] text-gray-400">{retryHint}</p>}
        {onReplay && (
          <button className={QUIET} onClick={onReplay}>
            Look at it again
          </button>
        )}
      </div>
    </section>
  );
}
