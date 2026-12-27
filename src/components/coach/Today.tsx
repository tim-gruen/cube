/**
 * Today's session: what is in it, why, and one button. It starts the session,
 * which then leads from block to block by itself (services/session), or goes on
 * with it. What each block asks for, starting only one of them, and the voice
 * are on request: whoever comes every evening needs none of it.
 */

import { useState } from "react";
import { drillOf, nextBlock, spentMs } from "../../logic/coach/session";
import { Check } from "lucide-react";
import { isDone, isPassed } from "../../logic/coach/progress";
import { PLAN_MINUTES, type StoredBlock, type StoredPlan } from "../../logic/coach/types";
import { setMinutes, startBlock, storedPlans } from "../../services/coachPlan";
import { sessionState, startSession } from "../../services/session";
import { openTab } from "../../services/tabNav";
import { useVoice } from "../../hooks/useVoice";
import { howOf, practiceKey } from "../../logic/practice/howTo";
import { HowTo } from "../practice/HowTo";
import { More, PRIMARY, QUIET } from "./parts";

/** Begun: how far it is. */
function Count({ b }: { b: StoredBlock }) {
  if (b.startedAt === null) return null;
  // blocks that ask for nothing but doing them
  const plain = b.spec.type === "solves" && b.spec.mark === "any";
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-[15px] tabular-nums text-gray-300">
      {isDone(b) && isPassed(b) && <Check size={18} aria-hidden />}
      {!isDone(b) ? `${b.done} of ${b.target}${plain || !b.done ? "" : `, ${b.passed} passed`}` : plain ? "Done" : `${b.passed} of ${b.done} passed${isPassed(b) ? "" : `, ${b.need} asked`}`}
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
  // what the day is about, until it is done
  const drill = drillOf(plan);
  const about = drill && !isDone(drill) ? drill : next;
  const why = about && [about.intro, whys.get(practiceKey(about)) ?? about.why].filter(Boolean).join(" ");
  const left = plan.blocks.filter((b) => !isDone(b));
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1 className="text-[28px] font-semibold leading-tight text-white">Today</h1>
        {!starter && (
          <div role="group" aria-label="Length of today's practice" className="-mr-3 flex">
            {PLAN_MINUTES.map((m) => (
              <button key={m} onClick={() => setMinutes(m)} aria-pressed={plan.minutes === m} className={`min-h-10 rounded-lg px-3 text-[15px] tabular-nums ${plan.minutes === m ? "bg-white/10 font-semibold text-white" : "text-gray-400 hover:text-white"}`}>
                {m} min
              </button>
            ))}
          </div>
        )}
      </div>
      <ol className="flex flex-col gap-2">
        {plan.blocks.map((b) => (
          <li key={b.id} aria-current={b.id === next?.id ? "step" : undefined} className="flex items-baseline justify-between gap-4">
            <span className={`min-w-0 text-lg leading-snug ${isDone(b) ? "text-gray-400" : b.id === about?.id ? "font-semibold text-white" : "text-gray-200"}`}>{b.title}</span>
            <Count b={b} />
          </li>
        ))}
      </ol>
      {why && <p className="max-w-prose text-lg leading-snug text-pretty text-gray-300">{why}</p>}
      {next ? (
        <button className={`${PRIMARY} self-start max-sm:self-stretch`} onClick={() => open(next.id, startSession)} disabled={opening !== null}>
          {opening === next.id ? "Opening" : state === "new" ? "Start today's session" : "Go on with today's session"}
        </button>
      ) : (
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
      {failed && <p className="text-[15px] text-gray-200">That could not be opened. Try once more, or start another block.</p>}
      {state === "new" && !starter && !storedPlans().some((p) => p.session) && (
        <p className="max-w-prose text-[15px] text-gray-400">It begins with a short warm-up and leads you from one exercise to the next. Your hands can stay on the cube.</p>
      )}
      <More label="More about today">
        <ul className="flex flex-col gap-3">
          {left.map((b) => (
            <li key={b.id} className="flex items-start justify-between gap-4">
              <span className="flex min-w-0 flex-col text-[15px] text-gray-400">
                <span className="text-gray-200">{b.title}</span>
                {b.goal}.
              </span>
              <button onClick={() => open(b.id, () => startBlock(b.id))} disabled={opening !== null} className={`${QUIET} shrink-0`} aria-label={`Start only ${b.title}`}>
                Only this
              </button>
            </li>
          ))}
        </ul>
        {about && howOf(about) && <HowTo how={howOf(about)!} planned />}
        <Voice />
      </More>
    </section>
  );
}
