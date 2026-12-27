/**
 * The top of an exercise page while a block of the coach is practised there,
 * the same on every page: "4 of 15", what counts, "Stop". It takes the place
 * of the site's header (services/practising), so there is nothing else to read
 * and nothing to press by mistake.
 *
 * What counts and the one thing to think of stand large until the first try
 * is over, each time the exercise takes its turn (a round of solves between
 * two of the drill). After that they are known, and what counts is there in
 * small. The symbol is the one of the plan and of the moment before it.
 */

import { type ReactNode, useLayoutEffect, useSyncExternalStore } from "react";
import type { Face } from "@wodzik/cubecore/core";
import type { TrainerType } from "../../types/trainer";
import { cueFor } from "../../logic/practice/howTo";
import { blockHow, coachPlanVersion, currentBlock, onCoachPlanChange, todaysBlock, todaysPlan } from "../../services/coachPlan";
import { practise } from "../../services/practising";
import { exerciseKind } from "../../logic/coach/names";
import { isWarmUp } from "../../logic/coach/session";
import { isSlowSet } from "../../logic/coach/types";
import { afterBlock, afterWords, isHeld, justBegun, leave } from "../../services/session";
import { QUIET } from "../crossTraining/ui";
import { KindSymbol } from "./KindSymbol";
import { NextButton } from "./NextButton";
import { Named } from "./Named";
import { LookPicture } from "./LookPicture";
import { Tally } from "./Tally";
import { lookAt } from "../../logic/practice/lookAt";

/** The block this page was opened for is finished, or its round with a miss that is to be read: going on is then the page's main button (`afterBlock`). */
export function useBlockDone(running: string | null): boolean {
  useSyncExternalStore(onCoachPlanChange, coachPlanVersion);
  const block = running ? todaysBlock(running) : null;
  return !!block && (block.done >= block.target || isHeld(block.id));
}

interface Props {
  block: string;
  /** The hands are busy: its room stays, so that nothing moves, but it is not to be read now. */
  turning?: boolean;
  /** Something is to be looked at on the cube: what counts was read before that. */
  looking?: boolean;
  /** Only the count, what counts and "Stop": the page says something large itself now. */
  brief?: boolean;
  /** The page says itself what to think of. */
  noCue?: boolean;
  /** The side at the bottom, where four turns of it go back to the plan once the block is done. */
  bottom?: Face | string | null;
}

export function SessionLine({ block: id, turning = false, looking = false, brief = false, noCue = false, bottom = null }: Props) {
  useSyncExternalStore(onCoachPlanChange, coachPlanVersion);
  useLayoutEffect(practise, []);
  // from the plan further down a long page
  useLayoutEffect(() => void window.scrollTo(0, 0), [id]);
  const block = todaysBlock(id);
  // the day's plan was made anew meanwhile
  if (!block) return <Row onStop={leave} />;
  const over = block.done >= block.target;
  const done = (over || isHeld(id)) && !brief;
  // of a round as well: drill and solves take turns, and each time something else counts
  const first = justBegun(block) && !over && !brief;
  const stored = todaysPlan()?.blocks.find((b) => b.id === id);
  const kind = stored && exerciseKind(stored);
  const clock = stored?.spec.type !== "solves" ? undefined : isSlowSet(stored) || isWarmUp(stored) ? ("slow" as const) : ("timed" as const);
  const how = blockHow(id);
  const cue = noCue ? "" : how ? cueFor(how) : block.why;
  // where to look says more than what kind of exercise it is
  const look = how && !noCue ? lookAt(how) : null;
  const goal = block.goal && `${block.goal}.`;
  return (
    <div data-testid="block" className={turning ? "invisible" : ""}>
      <Row symbol={kind && <KindSymbol kind={kind} size={22} className={first && !look ? "sm:hidden" : ""} />} count={`${Math.min(block.done, block.target)} of ${block.target}`} goal={first || done ? "" : goal} onStop={done && over ? undefined : leave} />
      {first && (
        <div className={`mt-2 flex items-start gap-5 ${looking ? "max-lg:hidden lg:invisible" : ""}`}>
          {look ? <LookPicture look={look} className="mt-1" /> : kind && <KindSymbol kind={kind} size={56} clock={clock} className="mt-1 max-sm:hidden" />}
          <div className="flex min-w-0 max-w-[46ch] flex-col gap-1 text-[22px] leading-snug text-pretty">
            <p className="text-white"><Named>{goal}</Named></p>
            {cue && cue !== block.goal && <p className="text-gray-300"><Named>{cue}</Named></p>}
          </div>
        </div>
      )}
      {block.note && !done && !brief && (
        <p className={`mt-2 max-w-[46ch] text-[22px] leading-snug text-gray-100 ${looking ? "max-lg:hidden lg:invisible" : ""}`} role="status">
          <Named>{block.note}</Named>
        </p>
      )}
      {done && (
        <div className="mt-2 flex flex-wrap items-start gap-x-6 gap-y-3">
          {over && (
            <p className="flex min-h-12 flex-wrap items-center gap-x-4 text-[22px] text-gray-100 tabular-nums">
              {block.target <= 25 && block.passed <= block.done && <Tally passed={block.passed} done={block.done} />}
              {block.passed} passed
            </p>
          )}
          <NextButton label={afterWords()} onClick={afterBlock} bottom={bottom} main />
        </div>
      )}
    </div>
  );
}

function Row({ symbol, count = "", goal = "", onStop }: { symbol?: ReactNode; count?: string; goal?: string; onStop?: () => void }) {
  return (
    // on a phone what counts takes one to three lines: the same room for all
    <div className={`session-line flex min-h-10 items-start gap-x-4 sm:gap-x-6 ${goal ? "max-sm:min-h-[4.625rem]" : ""}`}>
      <p data-now="count" className="flex shrink-0 items-center gap-3 whitespace-nowrap py-1.5 text-[18px] leading-7 font-semibold text-gray-100 tabular-nums">
        {symbol}
        {count}
      </p>
      <p className="min-w-0 flex-1 py-1.5 text-[15px] leading-7 text-gray-400 max-sm:leading-snug"><Named>{goal}</Named></p>
      {onStop && (
        <button className={`${QUIET} -mr-3 shrink-0`} onClick={onStop}>
          Stop
        </button>
      )}
    </div>
  );
}

/** Opened by the header: a started block of this kind can be gone on with. */
export function GoOnLine({ trainer, block: id }: { trainer?: TrainerType; block?: string | null }) {
  useSyncExternalStore(onCoachPlanChange, coachPlanVersion);
  const block = id ? todaysBlock(id) : currentBlock();
  if (!block || block.done >= block.target || (!id && block.trainer !== trainer)) return null;
  return (
    <div className="mt-3 flex min-h-10 flex-wrap items-center gap-x-3 text-[15px] text-gray-400" data-testid="go-on">
      <p className="tabular-nums">
        Today's plan: {block.name}, {block.done} of {block.target}.
      </p>
      <button className={QUIET} onClick={block.open}>
        Go on with it
      </button>
    </div>
  );
}
