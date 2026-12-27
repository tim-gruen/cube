/**
 * How to practise a weakness, wherever the site names one: the button that
 * starts the exercise, the steps in place on request, and the steps on the
 * way into a block. The words are logic/practice/howTo, the numbers those of
 * the coach's block (services/coachPlan). Used by any page that has a
 * PracticeRef:
 *
 *   <PracticeButton how={ref} why={sentence} />   the one button
 *   <HowTo how={ref} />                           "How to practise this", closed
 *   <BlockSteps block={id} />                     until the first try of a block is over
 *
 * Never to be shown while the cube is being turned.
 */

import { useState, useSyncExternalStore } from "react";
import { ChevronRight } from "lucide-react";
import { howTo, type PracticeRef, skillOf } from "../../logic/practice/howTo";
import { HowItLooks } from "../algDrill/HowItLooks";
import { F2lWay } from "./F2lWay";
import { drillCase } from "../../logic/caseStats";
import type { PartId } from "../../logic/coach/types";
import { blockHow, coachPlanVersion, onCoachPlanChange, practiceDraft, practiceTitle, startPractice, todaysBlock } from "../../services/coachPlan";

export const PRACTICE_BUTTON = "inline-flex min-h-10 items-center rounded-lg bg-white/10 px-4 text-[15px] font-semibold text-gray-100 hover:bg-white/20 disabled:opacity-60";

/** "Start 20 times T perm". Nothing where the app has no exercise for it: the steps say one without the app. */
export function PracticeButton({ how, why, part, className = PRACTICE_BUTTON }: { how: PracticeRef; why?: string; part?: PartId | null; className?: string }) {
  const [state, setState] = useState<"" | "opening" | "failed">("");
  const skill = skillOf(how);
  if (!skill) return null;
  const title = practiceTitle(how);
  const start = () => {
    setState("opening");
    startPractice(how, why, part).then(
      () => setState(""),
      () => setState("failed")
    );
  };
  return (
    <span className="flex flex-wrap items-center gap-3">
      <button className={className} onClick={start} disabled={state === "opening"}>
        {state === "opening" ? "Opening" : `Start ${title.split(",")[0]}`}
      </button>
      {state === "failed" && <span className="text-[15px] text-gray-300">That could not be opened. Try once more.</span>}
    </span>
  );
}

/** For the middle of a sentence; "F2L 4" and "PLL" stay as they are. */
const inner = (s: string) => (/^[A-Z][a-z ]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

/** The algorithm the user has chosen for a PLL. */
const usedAlg = (name: string) => {
  const algs = drillCase("pll", name)?.algList;
  return (algs?.find((a) => a.isDefault) ?? algs?.[0])?.alg;
};

export function Steps({ how }: { how: readonly string[] }) {
  if (how.length === 1) return <p>{how[0]}</p>;
  return (
    <ol className="flex list-decimal flex-col gap-1 pl-5 marker:text-gray-500">
      {how.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  );
}

/** What the exercise is and what counts, then how to see that it works. */
function Exercise({ how, planned }: { how: PracticeRef; planned: boolean }) {
  const h = howTo(how);
  const draft = planned ? null : practiceDraft(how);
  return (
    <>
      {h.exercise && "offApp" in h.exercise ? <p>The app has no exercise for this. Without it: {h.exercise.offApp}</p> : draft && <p>What counts: {inner(draft.goal)}.</p>}
      <p>
        It works when: {inner(h.check)}
        {h.basis === "thumb" && " These steps are a rule of thumb."}
      </p>
    </>
  );
}

/** Closed at first. Where knowing it is enough and there is nothing to repeat, the one sentence stands there instead. `planned`: beside a block that already says what counts. */
export function HowTo({ how, open = false, planned = false }: { how: PracticeRef; open?: boolean; planned?: boolean }) {
  const [shown, setShown] = useState(open);
  const h = howTo(how);
  if (!h.exercise) return <p className="max-w-prose text-[15px] text-gray-300">{h.how[0]}{h.basis === "thumb" && " That is a rule of thumb."}</p>;
  const steps = (
    <details open={open} onToggle={(e) => setShown(e.currentTarget.open)}>
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 text-[15px] text-gray-400 hover:text-gray-100 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={16} className="[[open]>summary>&]:rotate-90" aria-hidden />
        How to practise this
      </summary>
      {shown && (
        <div className="flex max-w-prose flex-col gap-2 pb-2 pl-5 text-[15px] text-gray-300">
          <Steps how={h.how} />
          <Exercise how={how} planned={planned} />
        </div>
      )}
    </details>
  );
  // a case seen late: what tells it, from every side
  if ((how.id === "oll-see" || how.id === "pll-see") && how.name)
    return (
      <div className="flex flex-col">
        <HowItLooks kind={how.id === "oll-see" ? "oll" : "pll"} name={how.name} alg={how.id === "pll-see" ? usedAlg(how.name) : undefined} />
        {steps}
      </div>
    );
  // "F2L 4" says nothing to anybody, and a way to learn has to be seen: its picture stands there from the start
  return how.kind === "f2l" && how.name ? (
    <div className="flex flex-col gap-1 pt-3">
      <F2lWay caseId={how.name} slot={how.slots?.[0] ?? "FR"} />
      {steps}
    </div>
  ) : (
    steps
  );
}

/**
 * A block's steps on the way in: until its first try is over, then never
 * again. `turning`: hidden, but its room stays, so nothing moves at the first
 * turn; a page that shows something else in its place just leaves it out.
 */
export function BlockSteps({ block, turning = false, className = "" }: { block: string | null; turning?: boolean; className?: string }) {
  useSyncExternalStore(onCoachPlanChange, coachPlanVersion);
  const how = block !== null && todaysBlock(block)?.done === 0 ? blockHow(block) : null;
  if (!how) return null;
  return (
    <div className={`max-w-prose text-[15px] text-gray-200 ${turning ? "invisible" : ""} ${className}`} data-testid="block-steps">
      <Steps how={howTo(how).how} />
    </div>
  );
}
