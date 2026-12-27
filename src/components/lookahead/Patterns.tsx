/**
 * "Your F2L patterns": what many tries and solves show together. At most three
 * statements, dearest first, each with its entry of the one catalogue
 * (components/practice/HowTo) and the button that starts exactly that; then the four slots; then the cases that still take too many
 * turns. How it is counted opens on request. With too little for a statement
 * the counts are there all the same, and it says what is missing.
 */

import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useF2lPatterns } from "../../hooks/useF2lPatterns";
import { MIN_F2LS, type Report } from "../../logic/f2lPatterns/patterns";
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

const SECOND = "inline-flex min-h-12 items-center rounded-xl bg-white/[0.08] px-5 text-[18px] font-semibold text-gray-100 hover:bg-white/[0.14] max-sm:w-full max-sm:justify-center";
const SOURCES: readonly (readonly [Source, string])[] = [
  ["drill", "In this drill"],
  ["solve", "In your solves"],
];
const ORDER = ["First", "Second", "Third", "Last"];

export function Patterns({ onBack }: { onBack: () => void }) {
  const { ready, done, total, report } = useF2lPatterns();
  const reading = !ready || done < total;
  const n = report.f2ls.drill + report.f2ls.solve;
  // the cases have their own list below, with a picture
  const statements = report.statements.filter((s) => s.type !== "case");
  const cases = n >= MIN_F2LS && (
    <Section title="Your weak F2L cases">
      {report.weak.length ? <WeakCases weak={report.weak} /> : <p className="max-w-prose text-[15px] text-gray-300">No case stands out. You solve them about as well as each other.</p>}
    </Section>
  );
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-12 px-4 py-6 sm:px-6 sm:py-10">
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
      </div>

      {/* what is said must not change under the eyes: only when all is read */}
      {!reading && (
        <>
          {statements.length > 0 ? (
            <ol className="flex flex-col gap-10">
              {statements.map((s, i) => {
                const t = statementText(s);
                return (
                  <li key={t.title} className="flex flex-col gap-3">
                    <h2 className="max-w-prose text-[22px] font-semibold leading-snug text-gray-100">{t.title}</h2>
                    <p className="max-w-prose text-[15px] tabular-nums text-gray-400">{t.counts}</p>
                    <PracticeButton how={t.how} why={t.line} part={s.type === "waste" ? "mistakes" : s.type === "stuck" || s.type === "choice" ? "f2l_turn" : "f2l_wait"} className={i === 0 ? PRIMARY : SECOND} />
                    {s.type === "choice" && <LookAtChoices examples={s.choice.examples} className={`${QUIET} -ml-3`} />}
                    <HowTo how={t.how} open={i === 0} />
                  </li>
                );
              })}
            </ol>
          ) : report.weak.length > 0 ? null : (
            <div className="flex flex-col gap-5">
              <p className="max-w-prose text-[22px] leading-snug text-gray-200">{silence(report)}</p>
              <button className={`${PRIMARY} self-start`} onClick={onBack}>
                Start the drill
              </button>
            </div>
          )}
          {/* nothing to say above: the cases are the first thing to do */}
          {!statements.length && report.weak.length > 0 && cases}
          <InSolves />
          {n > 0 && <Slots report={report} />}
          {(statements.length > 0 || !report.weak.length) && cases}
          {n > 0 && <Turns report={report} />}
          {n > 0 && <Counted report={report} />}
        </>
      )}
    </main>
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
      <p className="max-w-prose text-[18px] leading-snug text-gray-100">{text.title}</p>
      <p className="max-w-prose text-[15px] tabular-nums text-gray-400">{text.line}</p>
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
    <Section title="Pairs you had in time" aside={pick}>
      <SlotPicture slots={report.slots[src]} />
      {!report.enough && <p className="max-w-prose text-[15px] text-gray-400">Counts only. So few can look uneven by chance.</p>}
      {!report.held[src] && !report.statements.some((s) => s.type === "habit" && s.habit.atStart) && <p className="max-w-prose text-[15px] text-gray-400">{NOT_HELD}</p>}
      <More label="By place in the order">
        <ul className="flex flex-col gap-1 text-[15px] tabular-nums text-gray-300">
          {report.order[src].map((o, i) => o.n > 0 && <li key={i}>{`${ORDER[i]} pair: ${o.n - o.broke} of ${o.n} in time`}</li>)}
        </ul>
      </More>
    </Section>
  );
}

function Turns({ report }: { report: Report }) {
  const both = SOURCES.filter(([src]) => report.efficiency[src]);
  if (!both.length) return null;
  return (
    <Section title="Turns">
      <ul className="flex flex-col gap-3">
        {both.map(([src, label]) => {
          const e = report.efficiency[src]!;
          const trend = trendText(e);
          return (
            <li key={src} className="flex max-w-prose flex-col">
              {both.length > 1 && <span className="text-[15px] text-gray-400">{label}</span>}
              <span className="text-[18px] leading-snug tabular-nums text-gray-100">{efficiencyText(e)}</span>
              {trend && <span className="text-[15px] tabular-nums text-gray-400">{trend}</span>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function Counted({ report }: { report: Report }) {
  return (
    <More label="How this is counted">
      <div className="flex max-w-prose flex-col gap-2 text-[15px] leading-normal text-gray-400">
        <p>A pair was in time when you did not stop before it and made no turns for nothing: the top back and forth, moves taken back, a detour, or a pair put in wrong.</p>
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
