/**
 * "Your F2L patterns": what many tries and solves show together, as answers to
 * what a cuber asks. First how many turns are too many; then which cases have
 * no good solution, which slot is not looked ahead to, when it breaks down,
 * and whether an easier pair is passed over; the one that costs most first. Each answer has the button that starts
 * exactly that, and its entry of the one catalogue (components/practice/HowTo).
 * How it is counted opens on request. With too little for an answer the slots
 * are counted all the same, and it says what is missing.
 */

import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useBackLeaves } from "../../hooks/usePageHistory";
import { useF2lPatterns } from "../../hooks/useF2lPatterns";
import { type Answer, type Question, answers } from "../../logic/f2lPatterns/answers";
import { MIN_F2LS, type Report, type Statement } from "../../logic/f2lPatterns/patterns";
import type { Source } from "../../logic/f2lPatterns/rows";
import { NOT_HELD, efficiencyText, silence, statementText, trendText } from "../../logic/f2lPatterns/words";
import { LookAtChoices } from "../example/Look";
import { checkText, drillCheck } from "../../logic/lookahead/check";
import { coachSnapshot, onCoachData, openCoachData } from "../../services/coachData";
import { getTrainerAttempts } from "../../services/trainerStore";
import { HowTo, PracticeButton } from "../practice/HowTo";
import { More, PRIMARY, QUIET, Section } from "../coach/parts";
import { SlotPicture } from "./SlotPicture";
import { WeakCases } from "./WeakCases";
import { Named } from "../practice/Named";

const SECOND = "inline-flex min-h-12 items-center rounded-xl bg-white/[0.08] px-5 text-[18px] font-semibold text-gray-100 hover:bg-white/[0.14] max-sm:w-full max-sm:justify-center";
const SOURCES: readonly (readonly [Source, string])[] = [
  ["drill", "In this drill"],
  ["solve", "In your solves"],
];
const ORDER = ["First", "Second", "Third", "Last"];

const QUESTION: Record<Question, string> = {
  cases: "Which cases have no good solution yet?",
  slots: "Which slot do you not look ahead to?",
  when: "When does it break down?",
  choice: "Do you take the easiest pair first?",
};
const partOf = (s: Statement) => (s.type === "waste" ? "mistakes" : s.type === "stuck" || s.type === "choice" ? "f2l_turn" : "f2l_wait");

/** `fromDrill`: opened there, so the browser's back button goes back there too; else to the page it was opened from. */
export function Patterns({ onBack, fromDrill }: { onBack: () => void; fromDrill: boolean }) {
  useBackLeaves(fromDrill, onBack);
  const { reading, done, total, report } = useF2lPatterns();
  const n = report.f2ls.drill + report.f2ls.solve;
  const found = useMemo(() => (reading ? [] : answers(report)), [reading, report]);
  const nothing = !report.statements.length && !report.weak.length;
  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-col gap-10 px-4 pt-4 pb-10 sm:px-8">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h1 className="text-[28px] font-semibold leading-tight text-white">Your F2L patterns</h1>
          <button className={`${QUIET} max-sm:-ml-3`} onClick={onBack}>
            Back to the drill
          </button>
        </div>
        <p className="text-[15px] tabular-nums text-gray-400" aria-live="polite">
          {reading ? (total ? `Reading your F2Ls, ${done} of ${total}` : "Reading your F2Ls") : n ? from(report) : ""}
        </p>
        {!reading && report.enough && <Turns report={report} />}
      </div>
      {!reading && <InSolves />}

      {/* what is said must not change under the eyes: only when all is read */}
      {!reading && nothing && (
        <div className="flex flex-col gap-5">
          <p className="max-w-prose text-[22px] leading-snug text-gray-200"><Named>{silence(report)}</Named></p>
          <button className={`${PRIMARY} self-start`} onClick={onBack}>
            Start the drill
          </button>
        </div>
      )}
      {!reading && n > 0 && !report.enough && <Slots report={report} />}
      {!reading &&
        report.enough &&
        found.map((a, i) => (
          <section key={a.question} aria-labelledby={`q-${a.question}`} className="flex flex-col gap-4">
            {/* quieter than its answer */}
            <h2 id={`q-${a.question}`} className="text-[18px] text-gray-400">
              {QUESTION[a.question]}
            </h2>
            <Answered a={a} first={i === 0 && !nothing} />
            {a.question === "slots" && <Slots report={report} />}
            {a.question === "when" && <Order report={report} />}
          </section>
        ))}
      {!reading && n > 0 && <Counted report={report} />}
    </main>
  );
}

const NOTHING: Record<Question, string> = {
  cases: "None stands out. You solve them about as well as each other.",
  slots: "None stands out.",
  when: "At no point in particular.",
  choice: "Yes, as far as it can be told.",
};
/** What was found, each with the button that starts exactly that. `first`: the page's main one. */
function Answered({ a, first }: { a: Answer; first: boolean }) {
  if (a.weak.length) return <WeakCases weak={a.weak} main={first} />;
  if (!a.statements.length) return <p className="max-w-prose text-[22px] text-gray-200">{NOTHING[a.question]}</p>;
  return (
    <ul className="flex flex-col gap-10">
      {a.statements.map((s, i) => {
        const t = statementText(s);
        const main = first && i === 0;
        return (
          <li key={t.title} className="flex flex-col gap-3">
            <h3 className="max-w-prose text-[22px] font-semibold leading-snug text-gray-100"><Named>{t.title}</Named></h3>
            <p className="max-w-prose text-[15px] tabular-nums text-gray-400"><Named>{t.counts}</Named></p>
            <PracticeButton how={t.how} why={t.line} part={partOf(s)} className={main ? PRIMARY : SECOND} />
            {s.type === "choice" && <LookAtChoices examples={s.choice.examples} className={`${QUIET} -ml-3 self-start`} />}
            <HowTo how={t.how} open={main} />
          </li>
        );
      })}
    </ul>
  );
}

/** Whether it helps where it counts; nothing until there is something to compare. */
function InSolves() {
  useEffect(() => openCoachData(), []);
  const { all, allRead, done, total } = useSyncExternalStore(onCoachData, coachSnapshot);
  const text = useMemo(() => {
    const began = getTrainerAttempts().find((a) => a.type === "lookahead")?.endedAt;
    const c = allRead && total > 0 && done === total && began !== undefined ? drillCheck(all, began, Date.now()) : null;
    return c && checkText(c);
  }, [all, allRead, done, total]);
  if (!text) return null;
  return (
    <Section title="Since you began this drill">
      <p className="max-w-prose text-[18px] leading-snug text-gray-100"><Named>{text.title}</Named></p>
      <p className="max-w-prose text-[15px] tabular-nums text-gray-400"><Named>{text.line}</Named></p>
    </Section>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
function from({ f2ls }: Report): string {
  const parts = [f2ls.drill && plural(f2ls.drill, "try", "tries"), f2ls.solve && plural(f2ls.solve, "timed solve", "timed solves")].filter(Boolean);
  return `From your newest ${parts.join(" and ")}`;
}

/** One source at a time: a wait on the beat and a wait in a solve are not the same. */
function useSource(report: Report): { src: Source; pick: ReactNode } {
  const both = report.f2ls.drill > 0 && report.f2ls.solve > 0;
  const [chosen, setChosen] = useState<Source | null>(null);
  const src = chosen ?? (report.f2ls.drill >= MIN_F2LS || !report.f2ls.solve ? "drill" : "solve");
  return {
    src,
    pick: both ? (
      <div role="group" aria-label="Counted" className="-mx-3 flex">
        {SOURCES.map(([id, label]) => (
          <button key={id} aria-pressed={src === id} onClick={() => setChosen(id)} className={`min-h-10 rounded-lg px-3 text-[15px] ${src === id ? "bg-white/10 font-semibold text-white" : "text-gray-400 hover:text-white"}`}>
            {label}
          </button>
        ))}
      </div>
    ) : null,
  };
}

function Slots({ report }: { report: Report }) {
  const { src, pick } = useSource(report);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <p className="text-[15px] text-gray-300">Pairs you had in time</p>
        {pick}
      </div>
      <SlotPicture slots={report.slots[src]} />
      {!report.enough && <p className="max-w-prose text-[15px] text-gray-400">Counts only. So few can look uneven by chance.</p>}
      {!report.held[src] && !report.statements.some((s) => s.type === "habit" && s.habit.atStart) && <p className="max-w-prose text-[15px] text-gray-400">{NOT_HELD}</p>}
    </div>
  );
}

/** For those who want to look: which place in the order holds. */
function Order({ report }: { report: Report }) {
  const src: Source = report.f2ls.drill >= MIN_F2LS || !report.f2ls.solve ? "drill" : "solve";
  return (
    <More label="Pairs in time, by their place in the order">
      <ul className="flex flex-col gap-1 text-[15px] tabular-nums text-gray-300">
        {report.order[src].map((o, i) => o.n > 0 && <li key={i}>{`${ORDER[i]} pair: ${o.n - o.broke} of ${o.n}`}</li>)}
      </ul>
    </More>
  );
}

/** How many turns an F2L takes, against what is enough: in solves, where there are some, for that is what counts. */
function Turns({ report }: { report: Report }) {
  const e = (report.f2ls.solve >= MIN_F2LS && report.efficiency.solve) || report.efficiency.drill || report.efficiency.solve;
  if (!e) return null;
  const trend = trendText(e);
  return (
    <div className="mt-6 flex max-w-prose flex-col gap-1">
      <p className="text-[22px] leading-snug tabular-nums text-gray-100">{efficiencyText(e)}</p>
      <p className="text-[15px] tabular-nums text-gray-400">
        {e === report.efficiency.solve ? "In your solves." : "In this drill."} {trend}
      </p>
    </div>
  );
}

function Counted({ report }: { report: Report }) {
  return (
    <More label="How this is counted">
      <div className="flex max-w-prose flex-col gap-2 text-[15px] leading-normal text-gray-400">
        <p>A pair was in time when you did not stop before it and made no turns for nothing: the top back and forth, turns taken back, a detour, or a pair put in wrong.</p>
        <p>A stop is a missed beat in this drill, and a wait of 0.8 s or more in a timed solve. Turning the whole cube is not a stop.</p>
        <p>A good solution is the usual algorithm for the case. When a piece is stuck in another slot, it is the shortest everyday way to take it out first.</p>
        <p>
          A pattern is named only when it is very unlikely to be chance and your newest F2Ls still show it.
          {report.enough ? "" : ` That needs at least ${MIN_F2LS} F2Ls.`}
        </p>
      </div>
    </More>
  );
}
