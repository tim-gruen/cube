/**
 * Whether practising works, below everything else: passes, and the two or three
 * numbers that should go down, the last ten attempts against the ten before.
 */

import { useMemo, useState } from "react";
import { Check, Play, Repeat2, Trash2, X } from "lucide-react";
import type { TrainerAttempt } from "../../types/trainer";
import { formatTimeMs } from "../../logic/statistics";
import { MIN_COMPARE, RECENT, type Trend, trend } from "../../logic/crossTraining/trends";
import { type PassMark, countsAsPass } from "../../logic/crossTraining/passMark";
import { MISSES_DOWN, PASSES_UP } from "../../logic/crossTraining/progression";
import { ENOUGH_TRIES, LOOK_BACK, habits, telling } from "../../logic/crossTraining/habits";
import { Habits } from "./Habits";
import { QUIET, SECONDARY } from "./ui";

interface Metric {
  name: string;
  trend: Trend;
  format: (v: number) => string;
}

/** A longer look than this was a phone call, not planning. */
const AWAY_MS = 60_000;

const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 9950 ? 2 : 1)} s`;
const moves = (n: number) => n.toFixed(1);

function metricsOf(list: readonly TrainerAttempt[], plan: boolean): Metric[] {
  const measured = list.filter((a) => a.optimalLength > 0);
  return [
    { name: plan ? "Planning" : "Looking", trend: trend(list.map((a) => a.planMs ?? a.recognitionMs).filter((ms) => (ms ?? 0) <= AWAY_MS)), format: seconds },
    list.some((a) => a.secondPair)
      ? { name: "Wait before the first pair", trend: trend(list.map((a) => a.firstPair?.waitMs ?? undefined)), format: seconds }
      : { name: "Turning", trend: trend(list.map((a) => a.execMs ?? a.timeMs)), format: seconds },
    list.some((a) => a.secondPair)
      ? { name: "Wait before the second pair", trend: trend(list.map((a) => a.secondPair?.waitMs ?? undefined)), format: seconds }
      : list.some((a) => a.firstPair)
      ? { name: "Wait before the pair", trend: trend(list.map((a) => a.firstPair?.waitMs ?? undefined)), format: seconds }
      : measured.length
        ? { name: "Extra moves", trend: trend(measured.map((a) => Math.max(0, a.overhead)), "mean"), format: moves }
        : { name: "Moves", trend: trend(list.map((a) => a.moveCount), "mean"), format: moves },
  ].filter((m) => m.trend.now !== null);
}

const W = 240;
const H = 48;

/** One number over the last attempts. Lower is better in all of them, so down is always good. */
function TrendLine({ metric }: { metric: Metric }) {
  const { values, now, before } = metric.trend;
  const [at, setAt] = useState<number | null>(null);
  // One wild attempt must not flatten all the others: the scale stops at twice the usual.
  const sorted = [...values].sort((a, b) => a - b);
  const top = Math.max(1e-6, Math.min(sorted.at(-1)!, Math.max(sorted[sorted.length >> 1] * 2, sorted[Math.floor(sorted.length * 0.9)])));
  const x = (i: number) => 4 + (values.length > 1 ? (i / (values.length - 1)) * (W - 8) : W - 8);
  const y = (v: number) => 4 + (1 - Math.min(v, top) / top) * (H - 8);
  const shown = at ?? values.length - 1;
  const comparison = () => {
    if (at !== null) return values.length - at === 1 ? "The latest" : `${values.length - at - 1} before the latest`;
    if (before === null) return "";
    if (metric.format(now!) === metric.format(before)) return "Same as before";
    const down = now! < before;
    return (
      <>
        <span aria-hidden style={{ color: down ? "var(--insight-fast)" : "var(--insight-slow)" }}>
          {down ? "▼" : "▲"}
        </span>{" "}
        was {metric.format(before)}
      </>
    );
  };
  return (
    <figure className="min-w-0 max-w-72">
      <figcaption className="text-[15px] text-gray-400">{metric.name}</figcaption>
      <p className="text-[28px] font-semibold tabular-nums text-white leading-tight mt-0.5">{metric.format(at === null ? now! : values[at])}</p>
      <p className="text-[15px] text-gray-400 min-h-6">{comparison()}</p>
      {values.length > 1 && (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full mt-2 overflow-visible"
          role="img"
          aria-label={`${metric.name} over the last ${values.length} attempts, now ${metric.format(now!)}`}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setAt(Math.min(values.length - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (values.length - 1)))));
          }}
          onPointerLeave={() => setAt(null)}
        >
          <rect width={W} height={H} fill="transparent" />
          <line x1="0" x2={W} y1={H - 4} y2={H - 4} stroke="var(--color-gray-800)" />
          <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="var(--color-gray-400)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(shown)} cy={y(values[shown])} r="4" fill="var(--color-white)" stroke="var(--color-gray-950)" strokeWidth="2" />
        </svg>
      )}
    </figure>
  );
}

/** Passes and misses in a row, oldest first; told apart by shape as well. */
function Marks({ results }: { results: readonly boolean[] }) {
  return (
    <span className="flex gap-1.5" role="img" aria-label={results.map((p) => (p ? "passed" : "missed")).join(", ")}>
      {results.map((p, i) =>
        p ? (
          <span key={i} className="size-6 rounded-full bg-gray-200 text-gray-950 grid place-items-center">
            <Check size={14} strokeWidth={3} />
          </span>
        ) : (
          <span key={i} className="size-6 rounded-full border-2 border-gray-600 text-gray-500 grid place-items-center">
            <X size={12} strokeWidth={3} />
          </span>
        )
      )}
    </span>
  );
}

interface Props {
  /** The attempts that compare (same step, mode, length…), oldest first. */
  attempts: readonly TrainerAttempt[];
  /** For the list: this step's in this mode, whatever their length. */
  all: readonly TrainerAttempt[];
  plan: boolean;
  mark: PassMark;
  /** "Adapts to you": the step, what counts on it, and the ones beside it, in words. */
  auto: { now: string; next: string | null; back: string | null; results: readonly boolean[] } | null;
  /** The step has a shortest solution to compare with. */
  hasPass: boolean;
  /** So many pairs belong to it. */
  pairs: 0 | 1 | 2;
  onReview: (a: TrainerAttempt) => void;
  onRetry: (a: TrainerAttempt) => void;
  onDelete: (id: string) => void;
}

export function TrainerProgress({ attempts, all, plan, mark, auto, hasPass, pairs, onReview, onRetry, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  // Whatever their length: what costs something is compared with others of the same length.
  const looked = useMemo(() => (plan ? telling(all) : []), [all, plan]);
  const found = useMemo(() => (asked ? habits(looked, mark) : []), [asked, looked, mark]);
  if (!all.length && !auto) return null;
  const fresh = attempts.filter((a) => !a.retry);
  const recent = fresh.slice(-RECENT).map((a) => countsAsPass(a, mark));
  const passed = recent.filter(Boolean).length;
  // Given up: a miss, but no time to compare.
  const finished = fresh.filter((a) => !a.isDNF);
  const missing = RECENT + MIN_COMPARE - finished.length;
  const passText = plan ? "passed" : mark.maxOver ? `with ${mark.maxOver} extra ${mark.maxOver === 1 ? "move" : "moves"} or fewer` : "the shortest way";
  const results = auto ? auto.results : hasPass ? recent : [];
  return (
    <section className="flex flex-col gap-8" aria-label="Progress" data-testid="progress">
      <div className="flex flex-col gap-3">
        <h2 className="text-[22px] font-semibold text-white">
          {auto
            ? `Now: ${auto.now}`
            : hasPass && recent.length
              ? `${passed} of the last ${recent.length} ${passText}`
              : `${fresh.length} ${fresh.length === 1 ? "attempt" : "attempts"}`}
        </h2>
        {results.length > 0 && <Marks results={results} />}
        {auto && (
          <p className="text-[15px] text-gray-400">
            {auto.next ? `${PASSES_UP} passes out of ${RECENT} bring ${auto.next}.` : "This is the last step."} {auto.back && `After ${MISSES_DOWN} misses it goes back to ${auto.back}.`}
          </p>
        )}
      </div>
      {plan && looked.length > 0 && (
        <div className="flex flex-col items-start gap-3">
          {!asked && (
            <button className={SECONDARY} onClick={() => setAsked(true)}>
              What stands out?
            </button>
          )}
          {asked &&
            (found.length ? (
              <Habits habits={found} tries={Math.min(LOOK_BACK, looked.length)} />
            ) : (
              <p role="status" className="text-[18px] text-gray-200 max-w-[46ch]">
                {looked.length < ENOUGH_TRIES ? `Too early to say. Do ${ENOUGH_TRIES - looked.length} more.` : `Nothing clear in your last ${Math.min(LOOK_BACK, looked.length)} tries: no kind of cross costs you more than the others.`}
              </p>
            ))}
        </div>
      )}
      {finished.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-12 gap-y-8">
          {metricsOf(finished, plan).map((m) => (
            <TrendLine key={m.name} metric={m} />
          ))}
        </div>
      )}
      {finished.length > 0 && missing > 0 && (
        <p className="text-[15px] text-gray-400">
          Do {missing} more to see whether it is getting better.
        </p>
      )}
      {all.length > 0 && (
        <div>
          <button className={`${QUIET} -ml-3`} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide attempts" : "Show attempts"}
          </button>
          {open && (
            <ul className="mt-2">
              {[...all]
                .reverse()
                .slice(0, 30)
                .map((a) => (
                  <li key={a.id} className="flex items-center gap-1 sm:gap-3 text-[15px] tabular-nums text-gray-300">
                    <span className="w-20 shrink-0 whitespace-nowrap text-gray-500 hidden sm:block">{new Date(a.endedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    <span className="w-14 shrink-0 text-white font-medium">{formatTimeMs(a.timeMs)}</span>
                    <span className="flex-1 min-w-0 truncate">
                      {[
                        a.isDNF ? `given up after ${a.moveCount} ${a.moveCount === 1 ? "move" : "moves"}` : a.optimalLength ? `${a.firstPair?.crossMoves ?? a.moveCount} moves for ${a.optimalLength}` : `${a.moveCount} moves`,
                        a.firstPair && (a.firstPair.waitMs === null ? "xcross" : `pair after ${(a.firstPair.waitMs / 1000).toFixed(1)} s`),
                        pairs === 2 && a.secondPair?.waitMs != null && `second after ${(a.secondPair.waitMs / 1000).toFixed(1)} s`,
                        a.caseName,
                        a.passed === undefined || a.isDNF ? null : a.passed ? "passed" : "not passed",
                        a.retry && "again",
                        a.hintUsed && "with help",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                    {a.caseState && (
                      <>
                        <button className={`${QUIET} px-2.5!`} onClick={() => onReview(a)} aria-label="Look at this attempt" title="Look at this attempt">
                          <Play size={16} />
                        </button>
                        <button className={`${QUIET} px-2.5!`} onClick={() => onRetry(a)} aria-label="Try this case again" title="Try this case again">
                          <Repeat2 size={16} />
                        </button>
                      </>
                    )}
                    <button
                      className={`${QUIET} px-2.5!`}
                      onClick={() => {
                        if (confirm === a.id) onDelete(a.id);
                        setConfirm(confirm === a.id ? null : a.id);
                      }}
                      aria-label={confirm === a.id ? "Press again to delete" : "Delete"}
                      title={confirm === a.id ? "Press again to delete" : "Delete"}
                    >
                      {confirm === a.id ? "Delete?" : <Trash2 size={16} />}
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
