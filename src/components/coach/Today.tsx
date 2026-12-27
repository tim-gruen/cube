/**
 * Today's plan: a short list and one button. It starts the session, which then
 * leads from block to block by itself (services/session), or goes on with it.
 * The reason is given only for the block that is next, and for a case to
 * learn, which has nothing to do with the weakness of the day. Another one can
 * be started from its row; nothing has to be ticked off.
 */

import { useState } from "react";
import { nextBlock, spentMs } from "../../logic/coach/session";
import { Check } from "lucide-react";
import { isDone, isPassed } from "../../logic/coach/progress";
import { PLAN_MINUTES, type StoredBlock, type StoredPlan } from "../../logic/coach/types";
import { setMinutes, startBlock } from "../../services/coachPlan";
import { sessionState, startSession } from "../../services/session";
import { openTab } from "../../services/tabNav";
import { useVoice } from "../../hooks/useVoice";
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

/** The one switch for what is said out loud, anywhere on the site. */
function Voice() {
  const { on, set, hasVoice } = useVoice();
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-3 self-start text-[15px] text-gray-300 hover:text-gray-100">
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} className="size-5 accent-gray-100" />
      {hasVoice ? "Tell me the result out loud after each try" : "Play a sound for the result of each solve"}
    </label>
  );
}

export function Today({ plan, whys }: { plan: StoredPlan; whys: ReadonlyMap<string, string> }) {
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const now = Date.now();
  const next = nextBlock(plan, plan.session ? spentMs(plan, plan.session.startedAt, now) : 0);
  const state = sessionState(plan);
  const starter = plan.blocks.length === 1 && plan.blocks[0].skill === "solves";
  const open = (id: string, how: () => Promise<void>) => {
    setOpening(id);
    setFailed(false);
    how()
      .catch(() => setFailed(true))
      .finally(() => setOpening(null));
  };
  const start = (b: StoredBlock) => open(b.id, () => startBlock(b.id));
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
                {(on || (b.skill.startsWith("learn:") && !isDone(b))) && (b.intro || b.why) && <span className="text-[15px] text-gray-400">{[b.intro, whys.get(practiceKey(b)) ?? b.why].filter(Boolean).join(" ")}</span>}
                <span className="text-[15px]">
                  <Count b={b} />
                </span>
                {on && (
                  <button className={`${PRIMARY} mt-3 self-start max-sm:self-stretch`} onClick={() => open(b.id, startSession)} disabled={opening !== null}>
                    {opening === b.id ? "Opening" : state === "new" ? "Start today's session" : "Go on with today's session"}
                  </button>
                )}
                {on && state === "new" && !starter && <span className="mt-1 text-[15px] text-gray-400">It begins with a short warm-up and leads you from one exercise to the next. Your hands can stay on the cube.</span>}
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
          {/* reloaded before the end was seen */}
          {plan.session && plan.session.endedAt === undefined ? (
            <button className={PRIMARY} onClick={() => open("", startSession)} disabled={opening !== null}>
              Finish today's session
            </button>
          ) : (
            "That was today's practice."
          )}
          <button className={`${QUIET} max-sm:-ml-3`} onClick={() => openTab("solve")}>
            Solve some more
          </button>
        </div>
      )}
      <Voice />
      {failed && <p className="text-[15px] text-gray-200">That could not be opened. Try once more, or start another block.</p>}
    </Section>
  );
}
