/**
 * The coach's one solution (services/crossCoach): after an attempt the one its
 * advice is about, beside your own way; before it, the easiest. It arrives
 * when it is ready and is dropped when the summary goes, so nothing waits for it.
 */

import { type ReactNode, useEffect, useState } from "react";
import { Play } from "lucide-react";
import { type Frame, FRAMES, decodeState } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { type CoachedSolution, coachCross, compareWithCoached } from "../../services/crossCoach";
import { HoldPicture } from "./HoldLabel";
import { PRIMARY, QUIET } from "./ui";

/** A solution in large letters, with the hold it is lettered for when that is another one. */
export function Way({ tokens, frame, front, quietFirst = 0, onStep, onFollow }: { tokens: readonly string[]; frame?: Frame; front?: string; quietFirst?: number; onStep?: () => void; onFollow?: () => void }) {
  return (
    <div className="mt-1">
      {frame && front && (
        <p className="flex items-center gap-3 text-[18px] text-gray-200 my-2" data-testid="way-hold">
          <HoldPicture frame={frame} size={32} /> With {front} in front
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-[22px] font-semibold tabular-nums flex flex-wrap gap-x-2.5" data-testid="better">
          {tokens.map((t, i) => (
            <span key={i} className={i < quietFirst ? "text-gray-500" : "text-white"}>
              {t}
            </span>
          ))}
        </p>
        {onStep && (
          <button className={QUIET} onClick={onStep}>
            <Play size={16} /> Step through it
          </button>
        )}
      </div>
      {onFollow && (
        <button className={`${PRIMARY} mt-3`} onClick={onFollow}>
          Follow it on my cube
        </button>
      )}
    </div>
  );
}

type Found = { advice: string | null; solution: CoachedSolution | null; all: CoachedSolution[] } | "none" | null;

interface Props {
  attempt: TrainerAttempt;
  /** Say what to change. Off when the verdict already gave the one thing to do. */
  withAdvice: boolean;
  onStep?: (solutions: CoachedSolution[]) => void;
  onFollow?: (solution: CoachedSolution) => void;
  /** Whether there is one to follow, once that is known. */
  onFound: (better: boolean) => void;
  /** When the coach has nothing (it failed, or could not read the case). */
  fallback: ReactNode;
}

export function CoachedWay({ attempt: a, withAdvice, onStep, onFollow, onFound, fallback }: Props) {
  const [found, setFound] = useState<Found>(null);
  useEffect(() => {
    const abort = new AbortController();
    const state = a.caseState ? decodeState(a.caseState) : null;
    const frame = FRAMES.find((f) => f.id === a.frameId);
    if (!state || !frame) return setFound("none");
    coachCross(state, frame, { signal: abort.signal })
      .then((solutions) => {
        if (abort.signal.aborted) return;
        const c = compareWithCoached(state, frame, a.moves.map((m) => m.move), solutions);
        if (!c) return setFound("none");
        // "Yours works; … should be easier" would only say the solution twice.
        const same = !c.right && c.divergedAt === null;
        setFound({ advice: same ? null : c.advice, solution: c.right ? null : solutions[same ? 0 : c.closest], all: solutions });
        onFound(!c.right);
      })
      .catch((err) => {
        if (abort.signal.aborted) return;
        console.error("Trainer: coach", err);
        setFound("none");
      });
    return () => abort.abort();
    // One attempt per mounted summary: a later copy of it (with the analysis) has the same moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id]);

  if (found === "none") return fallback;
  // Its room is kept, so the buttons below do not move under the hand.
  if (!found) return <div className="min-h-[5.5rem]" aria-hidden />;
  const s = found.solution;
  const advice = withAdvice || !s ? found.advice : null;
  return (
    <div className="min-h-[5.5rem]" data-testid="coach">
      {advice && <p className="text-[18px] leading-snug text-gray-200 max-w-[46ch]">{advice}</p>}
      {s && (
        <>
          {!advice && <p className="text-[15px] text-gray-400">An easier way: {s.reasons.length ? s.reasons.join(", ") : `${s.moves} moves`}</p>}
          <Way tokens={s.tokens} frame={s.frame} front={s.front} onStep={onStep && (() => onStep(found.all))} onFollow={onFollow && (() => onFollow(s))} />
        </>
      )}
    </div>
  );
}
