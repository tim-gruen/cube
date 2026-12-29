/**
 * SolveHistory — the session's solves as a chart and a table, for looking
 * back; closed until asked for. A row opens the solve's analysis. "Don't
 * count" keeps a solve in the list but out of averages, bests, what is usual
 * and focus sets (a dropped cube, an interruption): the only correction a
 * smart cube leaves to make, since it sees a wrong last turn itself.
 *
 * A solve for the cross (SolveRecord.crossPractice) is in the list with a mark,
 * and like those not in the chart or its averages.
 *
 * Solve numbers are positions in the session (1 = oldest), so they stay when
 * the table is sorted.
 */

import { memo, useMemo, useRef, useState } from "react";
import { ChevronDown, FolderInput, Plus, Trash2 } from "lucide-react";
import { FLUENCY_TOOLTIP, recordFluency } from "../../logic/stageDetection/fluency";
import { formatRelativeTime, formatTime } from "../../logic/statistics";
import { solveEndedAt } from "../../services/solveStore";
import type { SolveRecord, StoredSession } from "../../types/solve";
import { StatsChart } from "../LazyStatsChart";

type SortKey = "nr" | "time" | "moves" | "tps" | "fluency";
/** The direction a first click gives: newest, fastest, fewest turns, most turns a second, best fluency on top. */
const FIRST_ASC: Record<SortKey, boolean> = { nr: false, time: true, moves: true, tps: false, fluency: false };
const LABEL: Record<SortKey, string> = { nr: "Solve", time: "Time", moves: "Turns", tps: "Turns/s", fluency: "Fluency" };

const PAGE_SIZE_KEY = "nact_solve_list_page_size";
const PAGE_SIZES: (number | "all")[] = [10, 25, 50, 100, "all"];
function readPageSize(): number | "all" {
  try {
    const raw = localStorage.getItem(PAGE_SIZE_KEY);
    if (raw === "all") return "all";
    if (PAGE_SIZES.includes(Number(raw))) return Number(raw);
  } catch {
    // the default
  }
  return 25;
}
const turnCount = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

interface HistoryActions {
  onOpen: (s: SolveRecord) => void;
  onDelete: (s: SolveRecord) => void;
  onMove: (s: SolveRecord, sessionId: string) => void;
  onMoveToNew: (s: SolveRecord) => void;
  onToggleCount: (s: SolveRecord) => void;
}
interface HistoryData {
  solves: SolveRecord[];
  sessions: StoredSession[];
  moveCountOnly: boolean;
}

/**
 * The page renders at every turn of the cube, with new functions each time.
 * The open list (a chart, up to thousands of rows) must not: that took 100 ms a
 * turn, and the scramble came into view 0.4 s after its first turn. So the
 * body gets functions that stay the same and call the newest ones.
 */
export function SolveHistory({ solves, sessions, moveCountOnly, ...actions }: HistoryData & HistoryActions) {
  const [open, setOpen] = useState(false);
  const newest = useRef<HistoryActions>(actions);
  newest.current = actions;
  const steady = useMemo<HistoryActions>(
    () => ({
      onOpen: (s) => newest.current.onOpen(s),
      onDelete: (s) => newest.current.onDelete(s),
      onMove: (s, sessionId) => newest.current.onMove(s, sessionId),
      onMoveToNew: (s) => newest.current.onMoveToNew(s),
      onToggleCount: (s) => newest.current.onToggleCount(s),
    }),
    []
  );
  const n = solves.length;
  if (!n) return null;
  return (
    <section aria-label="Solves in this session">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="-ml-1.5 flex min-h-11 items-center gap-2 text-[15px] text-gray-300 hover:text-white">
        <ChevronDown size={18} aria-hidden className={open ? "" : "-rotate-90"} />
        {n === 1 ? "1 solve in this session" : `All ${n} solves in this session`}
      </button>
      {open && <HistoryBody solves={solves} sessions={sessions} moveCountOnly={moveCountOnly} actions={steady} />}
    </section>
  );
}

const HistoryBody = memo(function HistoryBody({ solves, sessions, moveCountOnly, actions }: HistoryData & { actions: HistoryActions }) {
  const { onOpen, onDelete, onMove, onMoveToNew, onToggleCount } = actions;
  const [key, setKey] = useState<SortKey>("nr");
  const [asc, setAsc] = useState(false);
  const [size, setSize] = useState(readPageSize);
  const [page, setPage] = useState(1);
  const [moving, setMoving] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const columns: SortKey[] = moveCountOnly ? ["nr", "moves"] : ["nr", "time", "moves", "tps", "fluency"];
  const by = columns.includes(key) ? key : "nr";

  const sorted = useMemo(() => {
    const value = (r: SolveRecord, nr: number): number => {
      if (by === "nr") return nr;
      if (by === "time") return r.timeMs;
      if (by === "moves") return r.moveCount;
      if (by === "tps") return r.tps;
      return recordFluency(r) ?? (asc ? Infinity : -Infinity); // no fluency: last either way
    };
    return solves.map((record, i) => ({ record, nr: i + 1, v: value(record, i + 1) })).sort((a, b) => (a.v - b.v) * (asc ? 1 : -1));
  }, [solves, by, asc]);
  const counted = useMemo(() => solves.filter((s) => !s.excluded && !s.crossPractice && !s.isDNF).map((s) => (moveCountOnly ? s.moveCount : s.timeMs)), [solves, moveCountOnly]);
  // The averages under the chart are those at the top of the page: a DNF counts.
  const withDnf = useMemo(() => solves.filter((s) => !s.excluded && !s.crossPractice).map((s) => (moveCountOnly ? s.moveCount : s.isDNF ? Infinity : s.timeMs)), [solves, moveCountOnly]);
  const pages = size === "all" ? 1 : Math.max(1, Math.ceil(sorted.length / size));
  const at = Math.min(page, pages);
  const rows = size === "all" ? sorted : sorted.slice((at - 1) * size, at * size);

  const sort = (k: SortKey) => {
    if (k === by) setAsc((a) => !a);
    else {
      setKey(k);
      setAsc(FIRST_ASC[k]);
    }
    setPage(1);
  };
  const cell = "py-1 pr-4 text-[15px] tabular-nums whitespace-nowrap";
  const action = "min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg px-2 text-[13px] hover:bg-white/[0.06]";

  return (
    <div className="flex flex-col gap-6 pt-4">
      {counted.length > 1 && (moveCountOnly ? <StatsChart values={counted} withDnf={withDnf} formatValue={turnCount} height={260} /> : <StatsChart values={counted} withDnf={withDnf} height={260} />)}
      <div className="overflow-x-auto pb-2">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-white/10 text-left text-[13px] text-gray-400">
              {columns.map((k) => (
                <th key={k} className="pr-4 font-medium" aria-sort={k === by ? (asc ? "ascending" : "descending") : "none"}>
                  <button onClick={() => sort(k)} title={k === "fluency" ? FLUENCY_TOOLTIP : undefined} className={`min-h-10 whitespace-nowrap ${k === by ? "text-white" : "hover:text-white"}`}>
                    {LABEL[k]} {k === by && <span aria-hidden>{asc ? "↑" : "↓"}</span>}
                  </button>
                </th>
              ))}
              <th className="pr-4 font-medium">When</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ record: s, nr }) => {
              const fluency = recordFluency(s);
              const quiet = s.excluded ? "text-gray-500" : "text-gray-300";
              return (
                <tr key={s.id} onClick={() => onOpen(s)} className="cursor-pointer border-b border-white/[0.06] hover:bg-white/[0.03]">
                  <td className={`${cell} text-gray-500`}>
                    <button className="min-h-10 min-w-10 text-left" aria-label={`Open solve ${nr}`}>
                      {nr}
                    </button>
                  </td>
                  {!moveCountOnly && (
                    <td className={`${cell} font-semibold ${s.excluded ? "text-gray-500 line-through" : "text-gray-100"}`}>{s.isDNF ? "DNF" : formatTime(s.timeMs / 1000)}</td>
                  )}
                  <td className={`${cell} ${quiet}`}>{s.moveCount}</td>
                  {!moveCountOnly && <td className={`${cell} ${quiet}`}>{s.tps.toFixed(1)}</td>}
                  {!moveCountOnly && <td className={`${cell} ${quiet}`}>{fluency === null ? "" : `${fluency}%`}</td>}
                  <td className={`${cell} text-gray-400`}>
                    {solveEndedAt(s) ? formatRelativeTime(s.endedAt) : ""}
                    {s.crossPractice && (
                      <span title="A solve for the cross: not in your averages" className="ml-2 rounded bg-white/[0.08] px-1.5 py-0.5 text-[13px] text-gray-300">
                        Cross {s.crossPractice.length}
                      </span>
                    )}
                  </td>
                  <td className="text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => onToggleCount(s)} className={`${action} text-gray-400 hover:text-white`}>
                      {s.excluded ? "Count it again" : "Don't count"}
                    </button>
                    <span className="relative">
                      <button onClick={() => setMoving(moving === s.id ? null : s.id)} aria-label="Move to another session" title="Move to another session" className={`${action} text-gray-400 hover:text-white`}>
                        <FolderInput size={16} />
                      </button>
                      {moving === s.id && (
                        <span className="absolute top-full right-0 z-50 mt-1 flex w-56 flex-col rounded-xl border border-white/15 bg-gray-800 p-1 text-left shadow-2xl shadow-black/50">
                          {sessions
                            .filter((x) => x.id !== s.sessionId)
                            .map((x) => (
                              <button key={x.id} onClick={() => onMove(s, x.id)} className="min-h-10 rounded-lg px-3 text-left text-[15px] text-gray-200 hover:bg-white/[0.06]">
                                {x.name}
                              </button>
                            ))}
                          <button
                            onClick={() => {
                              setMoving(null);
                              onMoveToNew(s);
                            }}
                            className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-[15px] text-gray-300 hover:bg-white/[0.06]"
                          >
                            <Plus size={14} /> New session
                          </button>
                        </span>
                      )}
                    </span>
                    <button
                      onClick={() => (confirming === s.id ? onDelete(s) : setConfirming(s.id))}
                      onBlur={() => setConfirming(null)}
                      aria-label={confirming === s.id ? "Delete for good" : "Delete solve"}
                      title="Delete solve"
                      className={`${action} ${confirming === s.id ? "text-red-400" : "text-gray-400 hover:text-red-400"}`}
                    >
                      {confirming === s.id ? "Delete for good" : <Trash2 size={16} />}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {solves.length > 10 && (
        <div className="flex flex-wrap items-center gap-4 text-[15px] text-gray-400">
          {pages > 1 && (
            <>
              <button onClick={() => setPage(at - 1)} disabled={at <= 1} className="min-h-10 hover:text-white disabled:opacity-40">
                Previous
              </button>
              <span className="tabular-nums">
                Page {at} of {pages}
              </span>
              <button onClick={() => setPage(at + 1)} disabled={at >= pages} className="min-h-10 hover:text-white disabled:opacity-40">
                Next
              </button>
            </>
          )}
          <label className="flex items-center gap-2">
            Rows
            <select
              value={size}
              onChange={(e) => {
                const n = e.target.value === "all" ? "all" : Number(e.target.value);
                setSize(n);
                setPage(1);
                try {
                  localStorage.setItem(PAGE_SIZE_KEY, String(n));
                } catch {
                  // the choice just will not be kept
                }
              }}
              className="min-h-10 rounded-lg border border-white/15 bg-gray-900 px-2 text-gray-200"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n === "all" ? "All" : n}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
});
