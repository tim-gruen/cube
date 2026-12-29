/**
 * The per-solve insights in the app: the facts of the solve shown, its
 * baselines and verdict against the user's earlier solves, and the history
 * glue that keeps those earlier facts at hand.
 *
 * History: `primeInsights` (Solve page mount, a change to the sessions, a
 * deleted or moved solve, the stage-boundary heal finishing) works out which
 * solves count for baselines (not the Custom Scrambles session, not
 * move-count-only sessions, not a solve the user marked "don't count"), drops the cache if the algorithm sets changed,
 * prunes it (services/insightStore) and queues the solves without facts for a
 * background backfill — newest first, only as many as the stored cache keeps
 * (BACKFILL_LIMIT: nothing computed just to be evicted), one per idle
 * callback, paused while a solve is being timed or inspected, dropped when
 * the Solve page closes (`stopBackfill`). A record on an older stage
 * detection is computed on its healed boundaries in memory, not cached.
 * `addSolveInsights` (a solve was saved) computes the new solve's facts right
 * away, from memory — no storage read on that path. Changes dispatch
 * `nact-insights` (the backfill at most every NOTIFY_MS, and when it is done);
 * the hook re-renders.
 *
 * The all-time best per population comes from the records themselves (their
 * times), not from the cached facts, so a PB is a PB even when the old best's
 * facts are no longer cached.
 *
 * A shared solve (`readOnly`) is computed in memory only and compared with
 * nothing.
 *
 * Solves for the cross (SolveRecord.crossPractice) are no baseline: no best, no
 * usual time, no usual cross, no trend. Their OLLs and PLLs are like any other
 * and count for what a case usually takes. Judged themselves, they are not
 * compared where they were made easier.
 *
 * Gyroscope solves (rotations recorded, an orientation track): their facts
 * need the track (services/solveTracks — the regrips' time, insights/
 * rotations). Until the tracks have been read from IndexedDB, such a solve's
 * facts are worked out without it and NOT cached, and the backfill waits;
 * once read, everything is computed again (`nact-insights`). Move names in
 * the texts are the held ones (the move lists' own) for such a solve.
 */

import { useMemo, useSyncExternalStore } from "react";
import { heldSolve, loadSolveTracks, onSolveTracks, rotationSpansOf, solveTracksReady } from "../services/solveTracks";
import { heldTokens } from "../logic/solveRotations";
import { useMoveReading } from "./useMoveReading";
import type { SolveRecord, StoredSession } from "../types/solve";
import type { StageBoundary } from "../logic/stageDetection/types";
import { STAGES_VERSION } from "../logic/stageDetection/lastLayerShared";
import { detectorForMethod } from "../logic/stageDetection/methodRegistry";
import { computeStageBoundaries, startStateOf } from "../logic/stageDetection/methodTracker";
import { boundariesOf, computeFacts } from "../logic/insights/facts";
import { buildBaselines, forPractice } from "../logic/insights/baselines";
import { type VerdictRest, judgeSolve, practiceVerdict } from "../logic/insights/verdict";
import type { Baselines, SolveFacts, Verdict } from "../logic/insights/types";
import { getFacts, pruneFacts, putFacts, revalidateFacts } from "../services/insightStore";
import { populationOf } from "../logic/insights/facts";
import { CUSTOM_SCRAMBLES_SESSION_NAME } from "../services/solveStore";

const EVENT = "nact-insights";
/** Solves backfilled per prime, at most: about what the stored cache keeps (insightStore MAX_CHARS). */
const BACKFILL_LIMIT = 130;
/** The backfill re-renders at most this often (code review S5). */
const NOTIFY_MS = 500;
/** computeFacts + buildVerdict should stay under this (logged in dev). */
const SLOW_MS = 50;

let version = 0;
/** Ids of the solves that count for baselines; null until primed. */
let eligible: Set<string> | null = null;
/** Solves for the cross (SolveRecord.crossPractice): only what their OLLs and PLLs took counts. */
let practice = new Set<string>();
let queue: SolveRecord[] = [];
let paused = false;
let scheduled = false;
let lastNotify = 0;
/** Per population: the eligible records' (endedAt, timeMs), not DNF — for the all-time best. */
let times = new Map<string, { endedAt: number; timeMs: number }[]>();

function notify(): void {
  version++;
  lastNotify = Date.now();
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}
function subscribe(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
const getVersion = () => version;

/** Sessions whose solves are judged but never count for baselines. */
function ineligibleSessions(sessions: readonly StoredSession[]): Set<string> {
  return new Set(sessions.filter((s) => s.name === CUSTOM_SCRAMBLES_SESSION_NAME || s.moveCountOnly).map((s) => s.id));
}

const healed = new Map<string, StageBoundary[]>();
/** The record's boundaries on the current stage detection (recomputed in memory for a record on an older one). */
export function currentBoundaries(record: SolveRecord): StageBoundary[] {
  if (record.stagesVersion === STAGES_VERSION || record.method === "unknown") return boundariesOf(record);
  let bs = healed.get(record.id);
  if (!bs) {
    try {
      const moves = record.moves.map((m) => ({ move: m.move, relativeMs: m.relativeMs }));
      bs = computeStageBoundaries(detectorForMethod(record.method), moves, startStateOf(record.scramble));
    } catch {
      bs = boundariesOf(record);
    }
    healed.set(record.id, bs);
  }
  return bs;
}

/** Facts of a record: the cached ones, else computed (and cached if it is on the current stage detection and, a gyroscope solve, its track was read). */
function factsOf(recorded: SolveRecord, cache: boolean): SolveFacts | null {
  const record = heldSolve(recorded);
  const spans = rotationSpansOf(record);
  if (spans === undefined) void loadSolveTracks();
  if (cache) {
    const hit = getFacts(record.id);
    // cached before its track could be read (an import): computed again
    if (hit && !(spans && !hit.rotation)) return hit;
  }
  let f: SolveFacts | null = null;
  try {
    f = computeFacts(record, currentBoundaries(record), spans ?? null);
  } catch {
    f = null;
  }
  if (f && cache && record.stagesVersion === STAGES_VERSION && spans !== undefined) putFacts(f);
  return f;
}

// The tracks read: the backfill may go on, the solve shown is computed again.
onSolveTracks(() => {
  notify();
  schedule();
});

function step(): void {
  scheduled = false;
  if (paused) return;
  const record = queue.shift();
  if (!record) return;
  if (!getFacts(record.id)) factsOf(record, true);
  if (queue.length === 0 || Date.now() - lastNotify >= NOTIFY_MS) notify();
  schedule();
}

function schedule(): void {
  if (scheduled || paused || queue.length === 0) return;
  // gyroscope solves' facts need their tracks: none is computed before they are read
  if (!solveTracksReady()) {
    void loadSolveTracks();
    return;
  }
  scheduled = true;
  if (typeof requestIdleCallback === "function") requestIdleCallback(step, { timeout: 2000 });
  else setTimeout(step, 0);
}

/** Call on Solve page mount, when the sessions change, after a solve was deleted or moved, after the stage heal. */
export function primeInsights(solves: readonly SolveRecord[], sessions: readonly StoredSession[]): void {
  revalidateFacts();
  void loadSolveTracks();
  const out = ineligibleSessions(sessions);
  const read = solves.filter((s) => !out.has(s.sessionId) && !s.excluded);
  const ok = read.filter((s) => !s.crossPractice);
  practice = new Set(read.filter((s) => s.crossPractice).map((s) => s.id));
  eligible = new Set(ok.map((s) => s.id));
  times = new Map();
  for (const s of ok) {
    // as the facts: cube moves only, the current stage detection's boundaries (review A7)
    if (s.isDNF || s.method === "unknown" || s.moves.length === 0) continue;
    const pop = populationOf(s, currentBoundaries(s));
    let list = times.get(pop);
    if (!list) times.set(pop, (list = []));
    list.push({ endedAt: s.endedAt, timeMs: s.timeMs });
  }
  pruneFacts(new Set(solves.map((s) => s.id)));
  queue = read
    .filter((s) => s.method !== "unknown" && s.moves.length > 0 && s.stagesVersion === STAGES_VERSION) // the rest after the heal
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, BACKFILL_LIMIT)
    .filter((s) => !getFacts(s.id));
  notify();
  schedule();
}

/** Call when a solve was saved: facts now (synchronous, from memory), then the store. Null: unknown method, no moves, a move-count-only session. */
export function addSolveInsights(record: SolveRecord, sessions: readonly StoredSession[]): SolveFacts | null {
  const session = sessions.find((s) => s.id === record.sessionId);
  if (session?.moveCountOnly) return null; // never shown there (N5)
  const t0 = performance.now();
  const f = factsOf(record, true);
  const ms = performance.now() - t0;
  if (import.meta.env.DEV && ms > SLOW_MS) console.debug(`[insights] facts of the new solve took ${ms.toFixed(0)} ms`);
  if (!record.excluded && !ineligibleSessions(sessions).has(record.sessionId)) {
    if (record.crossPractice) practice.add(record.id);
    else (eligible ??= new Set()).add(record.id);
    if (f && !record.isDNF && !record.crossPractice) {
      let list = times.get(f.population);
      if (!list) times.set(f.population, (list = []));
      list.push({ endedAt: record.endedAt, timeMs: record.timeMs });
    }
  }
  notify();
  return f;
}

/** The Solve page closed: the rest of the backfill waits for the next prime (N8). */
export function stopBackfill(): void {
  queue = [];
  paused = false;
}

/** True while a solve is being timed or inspected: the backfill waits. */
export function setBackfillPaused(p: boolean): void {
  if (paused === p) return;
  paused = p;
  if (!p) schedule();
}

/** The best time of a population before `endedAt`, from the records (null: none). Exported for the tests. */
export function recordBestMs(population: string, endedAt: number): number | null {
  let best: number | null = null;
  for (const t of times.get(population) ?? []) if (t.endedAt < endedAt && (best === null || t.timeMs < best)) best = t.timeMs;
  return best;
}

/** Facts of the solves that count for baselines (those known so far). */
function earlierFacts(of = eligible): SolveFacts[] {
  if (!of) return [];
  const out: SolveFacts[] = [];
  for (const id of of) {
    const f = getFacts(id);
    if (f) out.push(f);
  }
  return out;
}

/** The facts of the solves that count for baselines, known so far (the trends view reads them: insights/trends). */
export const eligibleFacts = (): SolveFacts[] => earlierFacts();
/** Solves still queued for the backfill. */
export const backfillPending = (): number => queue.length;
/** Re-renders when the cached facts change (a backfill step, a new solve); returns a counter. */
export const useInsightsVersion = (): number => useSyncExternalStore(subscribe, getVersion, getVersion);

export interface SolveInsights {
  /** null: unknown method, no moves. */
  facts: SolveFacts | null;
  /** null for readOnly. */
  baselines: Baselines | null;
  verdict: Verdict | null;
  /** The items the verdict's caps left out, and the Session focus item in full (the analysis lists them). */
  rest: VerdictRest | null;
  /** Earlier solves of the same population are still being backfilled. */
  pending: boolean;
}

/** The solve as it must have been held: again once the tracks are read. */
export function useHeldSolve(record: SolveRecord | null): SolveRecord | null {
  const read = useSyncExternalStore(onSolveTracks, solveTracksReady, solveTracksReady);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => record && heldSolve(record), [record, read]);
}

export function useSolveInsights(
  recorded: SolveRecord | null,
  options: { readOnly?: boolean; nameOf?: (rawIndex: number) => string } = {}
): SolveInsights {
  const { readOnly = false } = options;
  const record = useHeldSolve(recorded);
  const v = useSyncExternalStore(subscribe, getVersion, getVersion);
  // Held names (the move lists' own) for a solve with rotations recorded, unless the caller has its own.
  const reading = useMoveReading();
  const nameOf = useMemo(() => {
    if (options.nameOf || !record) return options.nameOf;
    const held = heldTokens(record, reading);
    if (!held) return undefined;
    const names = new Map<number, string>();
    for (const t of held) if (t.kind === "move" && !names.has(t.index)) names.set(t.index, t.move);
    return (i: number) => names.get(i) ?? record.moves[i]?.move ?? "";
  }, [options.nameOf, record, reading]);
  // a gyroscope solve before the tracks were read: computed again once they are
  const tracksRead = solveTracksReady();
  const facts = useMemo(
    () => (record ? factsOf(record, !readOnly) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [record, readOnly, tracksRead]
  );
  const judged = useMemo(() => {
    if (!record || !facts) return { baselines: null, verdict: null, rest: null };
    const t0 = performance.now();
    const earlier = readOnly ? [] : earlierFacts();
    const before = (fs: SolveFacts[]) => fs.filter((e) => e.endedAt < facts.endedAt);
    const built = buildBaselines(facts.population, before(earlier), { rotations: !!facts.rotation, cases: readOnly ? [] : before(earlierFacts(practice)) });
    // the all-time best of the population, from the records (code review S2)
    const fromRecords = recordBestMs(facts.population, facts.endedAt);
    const best = built.bestTimeMs === null ? fromRecords : fromRecords === null ? built.bestTimeMs : Math.min(built.bestTimeMs, fromRecords);
    const baselines = record.crossPractice ? forPractice(built) : { ...built, bestTimeMs: best };
    const judged = judgeSolve({ rec: record, facts, earlier, nameOf, baselines });
    const { rest } = judged;
    // its time is no measure: the cross was picked, the plan had no limit
    const verdict = record.crossPractice ? practiceVerdict(judged.verdict) : judged.verdict;
    const ms = performance.now() - t0;
    if (import.meta.env.DEV && ms > SLOW_MS) console.debug(`[insights] verdict took ${ms.toFixed(0)} ms`);
    return { baselines: readOnly ? null : baselines, verdict, rest };
    // `v`: earlier facts changed (backfill, a new solve)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record, facts, readOnly, nameOf, v]);
  // pending: an earlier solve of this one's population is still queued (UX S1);
  // memoised — the Solve page renders every frame while timing (review A1),
  // and the queue only changes with a notify (`v`)
  const pending = useMemo(
    () => !readOnly && !!facts && queue.some((q) => q.endedAt < facts.endedAt && populationOf(q, currentBoundaries(q)) === facts.population),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [facts, readOnly, v]
  );
  return { facts, ...judged, pending };
}

