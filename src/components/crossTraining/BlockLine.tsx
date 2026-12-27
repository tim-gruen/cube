/** The coach's block being practised, in one quiet line: what counts, and how far. */

import { useSyncExternalStore } from "react";
import type { TrainerType } from "../../types/trainer";
import { coachPlanVersion, currentBlock, onCoachPlanChange, todaysBlock } from "../../services/coachPlan";
import { openTab } from "../../services/tabNav";
import { PRIMARY, QUIET } from "./ui";

/** The block this page was opened for is finished: going back to the plan is then the page's main button. */
export function useBlockDone(running: string | null): boolean {
  useSyncExternalStore(onCoachPlanChange, coachPlanVersion);
  const block = running ? todaysBlock(running) : null;
  return !!block && block.done >= block.target;
}

/** `running`: the block this page was opened for; without one, a started block of this trainer can be gone on with. */
export function BlockLine({ running, trainer }: { running: string | null; trainer?: TrainerType }) {
  useSyncExternalStore(onCoachPlanChange, coachPlanVersion);
  const block = running ? todaysBlock(running) : currentBlock();
  if (!block || (!running && block.trainer !== trainer)) return null;
  const done = block.done >= block.target;
  return (
    <>
    {block.note && !done && <p className="mt-3 max-w-prose text-[22px] leading-snug text-gray-100" role="status">{block.note}</p>}
    <div className="mt-3 flex flex-wrap items-center gap-x-3 min-h-10 text-[15px] text-gray-400" data-testid="block">
      <p className="tabular-nums">
        <span className="text-gray-200 font-medium">{block.title}.</span> {done ? `Done, ${block.passed} passed.` : `${block.goal}. ${block.done} done, ${block.passed} passed.`}
      </p>
      {done ? (
        <button className={running ? PRIMARY : QUIET} onClick={() => openTab("coach")}>
          Back to the plan
        </button>
      ) : (
        !running && (
          <button className={QUIET} onClick={block.open}>
            Go on with it
          </button>
        )
      )}
    </div>
    </>
  );
}
