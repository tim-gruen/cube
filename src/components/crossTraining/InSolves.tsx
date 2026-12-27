/** Below the exercises after the cross: whether the wait there got shorter in timed solves. Nothing until there is something to compare. */

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { TrainerAttempt } from "../../types/trainer";
import { afterCross, afterCrossText, practisedSince } from "../../logic/crossTraining/inSolves";
import { coachSnapshot, onCoachData, openCoachData } from "../../services/coachData";

export function InSolves({ attempts }: { attempts: readonly TrainerAttempt[] }) {
  // One try more or less changes nothing about it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const began = useMemo(() => practisedSince(attempts, Date.now()), []);
  return began === null ? null : <Since began={began} />;
}

function Since({ began }: { began: number }) {
  useEffect(() => openCoachData(() => [began]), [began]);
  const { all, allRead, done, total } = useSyncExternalStore(onCoachData, coachSnapshot);
  const text = useMemo(() => {
    const c = allRead && total > 0 && done === total ? afterCross(all, began, Date.now()) : null;
    return c && afterCrossText(c);
  }, [all, allRead, done, total, began]);
  if (!text) return null;
  return (
    <p className="mb-10 max-w-prose text-[18px] leading-snug text-gray-100" title={text.counts} data-testid="in-solves">
      {text.line}
    </p>
  );
}
