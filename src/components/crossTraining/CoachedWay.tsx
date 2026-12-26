/**
 * The coach's one solution (services/crossCoach): after an attempt the one its
 * advice is about, beside your own way; before it, the easiest. It arrives
 * when it is ready and is dropped when the summary goes, so nothing waits for it.
 */

import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { type Frame, FRAMES, decodeState } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { type CoachedSolution, type CrossComparison, coachCross, compareWithCoached } from "../../services/crossCoach";
import { HoldPicture } from "./HoldLabel";
import { QUIET } from "./ui";

/** A solution in large letters, with the hold it is lettered for when that is another one. */
export function Way({ tokens, frame, front, quietFirst = 0, onStep }: { tokens: readonly string[]; frame?: Frame; front?: string; quietFirst?: number; onStep?: () => void }) {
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
    </div>
  );
}

export interface Coached {
  comparison: CrossComparison;
  all: CoachedSolution[];
}

/** The coach's solutions for a cross attempt, and how it compares. Null: not yet; "none": he has nothing (not asked, it failed, or the case can't be read). */
export function useCoached(a: TrainerAttempt, wanted: boolean): Coached | "none" | null {
  const [found, setFound] = useState<Coached | "none" | null>(wanted ? null : "none");
  useEffect(() => {
    if (!wanted) return;
    const abort = new AbortController();
    const state = a.caseState ? decodeState(a.caseState) : null;
    const frame = FRAMES.find((f) => f.id === a.frameId);
    if (!state || !frame) return setFound("none");
    coachCross(state, frame, { signal: abort.signal })
      .then((all) => {
        if (abort.signal.aborted) return;
        const comparison = compareWithCoached(state, frame, a.moves.map((m) => m.move), all);
        setFound(comparison ? { comparison, all } : "none");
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
  return found;
}
