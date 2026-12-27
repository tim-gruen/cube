/**
 * Today's plan: a short list and one button, which always starts (or goes on
 * with) the next block. The reason is given only for that one, and for a case
 * to learn, which has nothing to do with the weakness of the day. Another block
 * can be started from its row; nothing has to be ticked off.
 */

import { useState } from "react";
import { Check } from "lucide-react";
import { isDone, isPassed } from "../../logic/coach/progress";
import { PLAN_MINUTES, type StoredBlock, type StoredPlan } from "../../logic/coach/types";
import { setMinutes, startBlock } from "../../services/coachPlan";
import { openTab } from "../../services/tabNav";
import { howOf, practiceKey } from "../../logic/practice/howTo";
import { HowTo } from "../practice/HowTo";
import { PRIMARY, QUIET, Section } from "./parts";

function Count({ b }: { b: StoredBlock }) {
  if (b.startedAt === null) return null;
  // blocks that ask for nothing but doing them
  const plain = b.spec.type === "solves" && b.spec.mark === "any";
  if (!isDone(b))
    return (
      <span className="tabular-nums text-gray-100">
        {b.done} of {b.target} done{plain || !b.done ? "" : `, ${b.passed} passed`}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums text-gray-100">
      {isPassed(b) && <Check size={18} aria-hidden />}
      {plain ? "Done" : `${b.passed} of ${b.done} passed${isPassed(b) ? "" : `, ${b.need} asked`}`}
    </span>
  );
}

export function Today({ plan, whys }: { plan: StoredPlan; whys: ReadonlyMap<string, string> }) {
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const running = plan.blocks.filter((b) => b.startedAt !== null && !isDone(b)).sort((a, b) => b.startedAt! - a.startedAt!)[0];
  const next = running ?? plan.blocks.find((b) => !isDone(b));
  const starter = plan.blocks.length === 1 && plan.blocks[0].skill === "solves";
  const start = (b: StoredBlock) => {
    setOpening(b.id);
    setFailed(false);
    startBlock(b.id)
      .catch(() => setFailed(true))
      .finally(() => setOpening(null));
  };
  const short = (b: StoredBlock) => b.title.split(",")[0];
  return (
    <Section
      title="Today"
      aside={
        !starter && (
          <div role="group" aria-label="Length of today's practice" className="-mr-3 flex">
            {PLAN_MINUTES.map((m) => (
              <button key={m} onClick={() => setMinutes(m)} aria-pressed={plan.minutes === m} className={`min-h-10 rounded-lg px-3 text-[15px] tabular-nums ${plan.minutes === m ? "bg-white/10 font-semibold text-white" : "text-gray-400 hover:text-white"}`}>
                {m} min
              </button>
            ))}
          </div>
        )
      }
    >
      <ol className="flex flex-col gap-5">
        {plan.blocks.map((b) => {
          const on = b.id === next?.id;
          return (
            <li key={b.id} className="flex items-start justify-between gap-4" aria-current={on ? "step" : undefined}>
              <div className={`flex min-w-0 flex-col gap-0.5 ${on ? "flex-1" : ""}`}>
                <span className={`text-lg leading-snug ${on ? "font-semibold text-white" : isDone(b) ? "text-gray-400" : "text-gray-200"}`}>{b.title}</span>
                {!isDone(b) && <span className="text-[15px] text-gray-400">{b.goal}.</span>}
                {(on || (b.skill.startsWith("learn:") && !isDone(b))) && b.why && <span className="text-[15px] text-gray-400">{whys.get(practiceKey(b)) ?? b.why}</span>}
                <span className="text-[15px]">
                  <Count b={b} />
                </span>
                {on && (
                  <button className={`${PRIMARY} mt-3 self-start max-sm:self-stretch`} onClick={() => start(b)} disabled={opening !== null}>
                    {opening === b.id ? "Opening" : b.startedAt === null ? `Start ${short(b)}` : `Go on with ${short(b)}`}
                  </button>
                )}
                {on && howOf(b) && (
                  <div className="mt-1">
                    <HowTo how={howOf(b)!} planned />
                  </div>
                )}
              </div>
              {!on && !isDone(b) && (
                <button onClick={() => start(b)} disabled={opening !== null} className={`${QUIET} -mr-3 shrink-0`} aria-label={`Start ${b.title}`}>
                  Start
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {!next && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-lg text-gray-200">
          That was today's practice.
          <button className={`${QUIET} max-sm:-ml-3`} onClick={() => openTab("solve")}>
            Solve some more
          </button>
        </div>
      )}
      {failed && <p className="text-[15px] text-gray-200">That could not be opened. Try once more, or start another block.</p>}
    </Section>
  );
}
