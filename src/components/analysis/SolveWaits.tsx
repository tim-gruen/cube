/**
 * SolveWaits — the cross judged with its inspection, and F2L as a flow: every
 * gap before a pair with the target it is held against and what the solve
 * shows about why it was long (logic/insights/f2lFlow). Waiting is the
 * largest cost of a 15 s solver (docs/coach/01-research.md §2.2), so it is
 * told gap by gap, not as one sum.
 *
 * A gap within its target is a number and nothing else. A reason is only
 * written when the recorded solve proves it. A row plays its moment.
 */

import { useMemo } from "react";
import type { SolveRecord } from "../../types/solve";
import type { StageBoundary } from "../../logic/stageDetection/types";
import { causeWords, f2lFlow } from "../../logic/insights/f2lFlow";
import { CROSS_GAP_MS, GAP_TARGETS } from "../../logic/insights/gapTargets";
import type { Level } from "../../logic/insights/levels";
import { pairWord } from "../../logic/insights/takeaway";
import type { SolveFacts } from "../../logic/insights/types";
import { Named } from "../practice/Named";

interface SolveWaitsProps {
  record: SolveRecord;
  facts: SolveFacts;
  boundaries: readonly StageBoundary[];
  level: Level;
  /** The fewest turns the cross could take; null: unknown (yet). */
  crossOptimal: number | null;
  onPlay: (fromMs: number, toMs: number, unit: string) => void;
}

/** A stop inside a pair worth a line of its own. */
const LONG_STOP_MS = 600;
const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const s2 = (ms: number) => (ms / 1000).toFixed(2);

interface Row {
  id: string;
  name: string;
  ms: number;
  /** The target; null: none, the row is only there because it was long. */
  goal: number | null;
  why: string | null;
  fromMs: number;
  unit: string;
}

/** The cross in one or two sentences: turns against the shortest, stops, the time taken to plan. */
function crossWords(record: SolveRecord, facts: SolveFacts, optimal: number | null): string | null {
  const u = facts.units.find((x) => x.id === "cross");
  if (!u || u.startMove === null || u.endMove === null) return null;
  const stops: number[] = [];
  for (let i = u.startMove + 1; i <= u.endMove; i++) {
    const g = record.moves[i].relativeMs - record.moves[i - 1].relativeMs;
    if (g > CROSS_GAP_MS) stops.push(g);
  }
  const over = optimal === null ? null : u.moves - optimal;
  const turns = `${u.moves} turns in ${s1(u.totalMs)}${over === null ? "" : over <= 0 ? ", the fewest possible" : `, ${over} more than the shortest way`}.`;
  const plan = facts.planMs === undefined ? "" : ` You planned for about ${Math.max(1, Math.round(facts.planMs / 1000))} s`;
  const flow = stops.length ? `${stops.length === 1 ? "stopped once" : `stopped ${stops.length} times`} inside it, ${stops.length === 1 ? "for" : "the longest for"} ${s1(Math.max(...stops))}.` : "turned it without a stop.";
  return `${turns}${plan ? `${plan} and ${flow}` : ` You ${flow}`}`;
}

export function SolveWaits({ record, facts, boundaries, level, crossOptimal, onPlay }: SolveWaitsProps) {
  const rows = useMemo(() => {
    const T = GAP_TARGETS[level];
    const out: Row[] = [];
    for (const p of f2lFlow(record, facts, boundaries)) {
      const goal = p.first ? T.first : T.pair;
      const long = p.gapMs > goal;
      const why = !long ? null : p.first ? [causeWords(p), "A pair chosen in inspection removes most of this wait"].filter(Boolean).join(". ") : causeWords(p);
      out.push({ id: p.unit, name: `Before ${pairWord(p.unit)}`, ms: p.gapMs, goal, why, fromMs: p.fromMs, unit: p.unit });
      if (p.stop && p.stop.ms >= LONG_STOP_MS)
        out.push({ id: `${p.unit}-stop`, name: `Inside ${pairWord(p.unit)}`, ms: p.stop.ms, goal: null, why: p.stop.secondLook ? "You turned the top, then looked again" : null, fromMs: p.stop.fromMs, unit: p.unit });
    }
    return out;
  }, [record, facts, boundaries, level]);
  const cross = useMemo(() => crossWords(record, facts, crossOptimal), [record, facts, crossOptimal]);
  if (!cross && !rows.length) return null;
  // one stands out, not everything over a goal that is still far
  const over = rows.filter((r) => r.goal === null || r.ms > r.goal);
  const longest = over.sort((a, b) => b.ms - a.ms)[0];

  return (
    <div className="flex flex-col gap-5">
      {cross && (
        <section>
          <h3 className="text-[18px] font-semibold text-white">Cross</h3>
          <p className="mt-1 text-[15px] text-gray-300"><Named>{cross}</Named></p>
        </section>
      )}
      {rows.length > 0 && (
        <section>
          <h3 className="text-[18px] font-semibold text-white">Waiting in F2L</h3>
          <ul className="mt-1">
            {rows.map((r) => {
              const long = r === longest;
              return (
                <li key={r.id}>
                  <button
                    onClick={() => onPlay(Math.max(0, r.fromMs - 400), r.fromMs + r.ms + 400, r.unit)}
                    title="Play this moment"
                    className="grid min-h-11 w-full grid-cols-[1fr_auto] items-baseline gap-x-4 rounded-md py-2 text-left text-[15px] hover:bg-white/[0.04]"
                  >
                    <span className={long ? "font-semibold text-gray-100" : "text-gray-400"}><Named>{r.name}</Named></span>
                    <span className="tabular-nums">
                      <span className={long ? "font-semibold text-gray-100" : "text-gray-400"}>{s2(r.ms)}</span>
                      <span className="inline-block w-24 text-right text-gray-400">{r.goal === null ? "" : `goal ${s2(r.goal)}`}</span>
                    </span>
                    {r.why && <span className="col-span-2 text-gray-400"><Named>{`${r.why}.`}</Named></span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
