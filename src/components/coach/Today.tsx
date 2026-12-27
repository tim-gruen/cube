/**
 * Today's session: the names of its exercises and one button. It starts the
 * session, which then leads from block to block by itself (services/session),
 * or goes on with it. How long, for which goal and whether it talks stand
 * behind the "30 min": whoever comes every evening changes none of it.
 * `WhyAndHow` is the same day on request: what each block asks for, and
 * starting only one of them.
 */

import { type ReactNode, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { exerciseKind, exerciseName } from "../../logic/coach/names";
import { drillOf, nextBlock, spentMs } from "../../logic/coach/session";
import { isDone } from "../../logic/coach/progress";
import { PLAN_MINUTES, type StoredBlock, type StoredPlan } from "../../logic/coach/types";
import { setMinutes, startBlock } from "../../services/coachPlan";
import { beginsWarm, sessionState, startSession } from "../../services/session";
import { openTab } from "../../services/tabNav";
import { useVoice } from "../../hooks/useVoice";
import { howOf } from "../../logic/practice/howTo";
import { HowTo } from "../practice/HowTo";
import { KindSymbol } from "../practice/KindSymbol";
import { Fold, PRIMARY, QUIET } from "./parts";
import { Named } from "../practice/Named";

const FAILED = "That could not be opened. Try once more.";
/** Before there are solves enough for a plan: solves, and nothing to choose. */
const isStarter = (p: StoredPlan) => p.blocks.length === 1 && p.blocks[0].skill === "solves";
/** What the day is about, until it is done. */
export function aboutToday(p: StoredPlan): StoredBlock | null {
  const drill = drillOf(p);
  return drill && !isDone(drill) ? drill : nextBlock(p, p.session ? spentMs(p, p.session.startedAt, Date.now()) : 0);
}

/** The one switch for what is said out loud, anywhere on the site. */
function Voice() {
  const { on, set, hasVoice } = useVoice();
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-3 self-start text-[15px] text-gray-300 hover:text-gray-100">
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} className="size-5 accent-gray-100" />
      {hasVoice ? "Talk to me while I practise" : "Play a sound for the result of each solve"}
    </label>
  );
}

/** Each name once, in the order of the day. */
function names(plan: StoredPlan): { name: string; blocks: StoredBlock[] }[] {
  const out: { name: string; blocks: StoredBlock[] }[] = beginsWarm(plan) ? [{ name: "Warm up", blocks: [] }] : [];
  for (const b of plan.blocks) {
    const name = exerciseName(b);
    const same = out.find((x) => x.name === name);
    if (same) same.blocks.push(b);
    else out.push({ name, blocks: [b] });
  }
  return out;
}

export function Today({ plan, goal }: { plan: StoredPlan; goal: ReactNode }) {
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState(false);
  const [options, setOptions] = useState(false);
  const state = sessionState(plan);
  const starter = isStarter(plan);
  const start = () => {
    setOpening(true);
    setFailed(false);
    startSession()
      .catch(() => setFailed(true))
      .finally(() => setOpening(false));
  };
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-[22px] font-semibold text-gray-100">
        {starter ? (
          "Today"
        ) : (
          <button onClick={() => setOptions(!options)} aria-expanded={options} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 tabular-nums hover:bg-white/[0.06]">
            Today, {plan.minutes} min
            <ChevronDown size={18} aria-hidden className={`text-gray-400 ${options ? "rotate-180" : ""}`} />
          </button>
        )}
      </h2>
      {options && !starter && (
        <div className="flex flex-col gap-2 pb-2">
          <div role="group" aria-label="Length of today's practice" className="-ml-3 flex">
            {PLAN_MINUTES.map((m) => (
              <button key={m} onClick={() => setMinutes(m)} aria-pressed={plan.minutes === m} className={`min-h-10 rounded-lg px-3 text-[15px] tabular-nums ${plan.minutes === m ? "bg-white/10 font-semibold text-white" : "text-gray-400 hover:text-white"}`}>
                {m} min
              </button>
            ))}
          </div>
          {goal}
          <Voice />
        </div>
      )}
      <ol data-now="today" className="flex flex-col gap-1.5">
        {names(plan).map(({ name, blocks }) => {
          const done = blocks.length > 0 && blocks.every(isDone);
          return (
            <li key={name} className={`flex items-center gap-2 text-lg leading-snug ${done ? "text-gray-400" : "text-gray-200"}`}>
              <KindSymbol kind={blocks[0] ? exerciseKind(blocks[0]) : "solve"} size={22} className={`mr-1 ${done ? "opacity-45" : ""}`} />
              <Named>{starter ? blocks[0].title : name}</Named>
              {done && <Check size={18} role="img" aria-label="Done" />}
            </li>
          );
        })}
      </ol>
      {state !== "done" ? (
        <button data-now="go" className={`${PRIMARY} mt-2 self-start max-sm:self-stretch`} onClick={start} disabled={opening}>
          {opening ? "Opening" : state === "new" ? "Start" : "Go on"}
        </button>
      ) : (
        <div data-now="go" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-lg text-gray-200">
          {/* reloaded before the end was seen */}
          {plan.session && plan.session.endedAt === undefined ? (
            <button className={PRIMARY} onClick={start} disabled={opening}>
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
      {failed && <p className="text-[15px] text-gray-200">{FAILED}</p>}
    </section>
  );
}

export function WhyAndHow({ plan }: { plan: StoredPlan }) {
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState(false);
  const about = aboutToday(plan);
  const how = about && howOf(about);
  const left = plan.blocks.filter((b) => !isDone(b));
  const only = (id: string) => {
    setOpening(true);
    setFailed(false);
    startBlock(id)
      .catch(() => setFailed(true))
      .finally(() => setOpening(false));
  };
  if (!left.length) return null;
  return (
    <Fold title="Why, and how">
      {how && <HowTo how={how} open planned />}
      <ul className="flex flex-col gap-4">
        {left.map((b) => (
          <li key={b.id} className="flex items-start justify-between gap-4">
            <span className="flex min-w-0 max-w-prose flex-col gap-0.5 text-[15px] leading-snug text-gray-400">
              <span className="text-gray-200"><Named>{b.title}</Named></span>
              <span>{b.goal}.</span>
              {b.why && <span><Named>{b.why}</Named></span>}
            </span>
            <button onClick={() => only(b.id)} disabled={opening} className={`${QUIET} shrink-0`} aria-label={`Only this: ${b.title}`}>
              Only this
            </button>
          </li>
        ))}
      </ul>
      {failed && <p className="text-[15px] text-gray-200">{FAILED}</p>}
    </Fold>
  );
}
