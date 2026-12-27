/**
 * The coach's rows (logic/coach/rows): every solve read once, a few hundred
 * bytes each, kept so that a history of thousands opens at once.
 *
 * Reading a solve means replaying it and finding its cases, a few ms. So the
 * first visit reads the newest READ_LIMIT in short slices between which the
 * page can draw and react (`done` / `total` say how far it is), only while a
 * Coach page is open (`openCoachData`), never while a solve is timed.
 * With more solves than that in the review's five weeks, or practice further
 * back, those are read after it: the page is complete without them, only the
 * review gets more to compare with (`all`).
 *
 * Kept in an IndexedDB database of its own, not in localStorage: that is
 * nearly full of solves, and what does not fit there costs the user solves.
 * It is a cache: dropped whole when what a row is made from changes (KEY),
 * not in backups, safe to delete. Without IndexedDB it lives in memory.
 *
 * Which solves count: those that count for the insights' baselines (not the
 * Custom Scrambles session, not move-count-only ones, not those the user took
 * out), without DNFs.
 */

import { computeFacts, populationOf } from "../logic/insights/facts";
import { INSIGHTS_VERSION } from "../logic/insights/types";
import { STAGES_VERSION } from "../logic/stageDetection/lastLayerShared";
import { tableInSteps } from "../logic/crossTraining/shortScramble";
import { warmMatchers } from "../logic/solveCases";
import { mainRows, rowOf } from "../logic/coach/rows";
import { type CoachRow, ROW_VERSION } from "../logic/coach/types";
import { REVIEW_DAYS } from "../logic/coach/review";
import type { SolveRecord } from "../types/solve";
import { currentBoundaries } from "../hooks/useSolveInsights";
import { algsFingerprint, getFacts } from "./insightStore";
import { heldSolve, loadSolveTracks, rotationSpansOf } from "./solveTracks";
import { CUSTOM_SCRAMBLES_SESSION_NAME, getSessions, getSolves, solveEndedAt } from "./solveStore";

/** How many of the newest solves are read (the findings look at 500). */
export const READ_LIMIT = 500;
/** One slice of reading, ms. */
const SLICE_MS = 12;
/** The case matchers are built ahead only when this many solves wait. */
const WARM_FROM = 30;
/** How often a longer reading tells the page. */
const NOTIFY_MS = 400;

const DB = "nact_coach";
const STORE = "rows";
const KEY_ID = "\u0000key";

let rows = new Map<string, CoachRow | null>();
let key = "";
let loaded: Promise<void> | null = null;
let queue: SolveRecord[] = [];
/** Older solves, for the review only. */
let later: SolveRecord[] = [];
let startsOf: () => number[] = () => [];
let warm: Generator<void> | null = null;
/** How long each cross could have been (the findings ask): the table is made here, in slices, and counts as one more solve to read until it is there. */
let lengths: Generator<void> | null = tableInSteps();
let total = 0;
let users = 0;
let running = false;
let unsaved: [string, CoachRow | null][] = [];
let version = 0;
const listeners = new Set<() => void>();

function notify(): void {
  version++;
  snapshot = null;
  for (const l of [...listeners]) l();
}
export function onCoachData(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ─── the database ───

let db: Promise<IDBDatabase | null> | null = null;
function openDb(): Promise<IDBDatabase | null> {
  db ??= new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return db;
}
async function readAll(): Promise<Map<string, unknown>> {
  const d = await openDb();
  if (!d) return new Map();
  return new Promise((resolve) => {
    try {
      const store = d.transaction(STORE, "readonly").objectStore(STORE);
      const keys = store.getAllKeys();
      const values = store.getAll();
      values.onsuccess = () => resolve(new Map(keys.result.map((k, i) => [String(k), values.result[i]])));
      values.onerror = () => resolve(new Map());
    } catch {
      resolve(new Map());
    }
  });
}
async function write(run: (s: IDBObjectStore) => void): Promise<void> {
  const d = await openDb();
  if (!d) return;
  try {
    run(d.transaction(STORE, "readwrite").objectStore(STORE));
  } catch {
    // a cache: the rows are read again next time
  }
}
function save(): void {
  if (!unsaved.length) return;
  const list = unsaved;
  unsaved = [];
  void write((s) => list.forEach(([id, r]) => s.put(r, id)));
}

const currentKey = () => [ROW_VERSION, INSIGHTS_VERSION, STAGES_VERSION, algsFingerprint()].join("|");
/** What was kept, if it is still made the same way. */
function load(): Promise<void> {
  const now = currentKey();
  if (loaded && now === key) return loaded;
  key = now;
  rows = new Map();
  loaded = (async () => {
    const all = await readAll();
    if (key !== now) return;
    if (all.get(KEY_ID) !== now) {
      await write((s) => {
        s.clear();
        s.put(now, KEY_ID);
      });
      return;
    }
    all.delete(KEY_ID);
    for (const [id, r] of all) if (!rows.has(id)) rows.set(id, r as CoachRow | null);
  })();
  return loaded;
}

// ─── reading ───

function read(recorded: SolveRecord): CoachRow | null {
  const record = heldSolve(recorded);
  const spans = rotationSpansOf(record);
  let row: CoachRow | null = null;
  try {
    const cached = getFacts(record.id);
    const facts = cached && !(spans && !cached.rotation) ? cached : computeFacts(record, currentBoundaries(record), spans ?? null);
    row = facts && rowOf(facts, { ...record, cfop: currentBoundaries(record) });
  } catch {
    row = null;
  }
  rows.set(record.id, row);
  // read without its rotations (they are still loading): not for good
  if (spans !== undefined) unsaved.push([record.id, row]);
  return row;
}

/** Solves read before the start of something practised, to compare with. */
const BEFORE_START = 200;
/**
 * Of `solves` (newest first), what the review needs beyond the newest
 * READ_LIMIT: its five weeks, and the solves just before each start.
 */
export function olderToRead<S extends { endedAt: number }>(solves: readonly S[], now: number, starts: readonly number[]): S[] {
  const want = new Set<number>();
  for (let i = READ_LIMIT; i < solves.length && solves[i].endedAt > now - REVIEW_DAYS * 86_400_000; i++) want.add(i);
  for (const t of starts) {
    const from = solves.findIndex((s) => s.endedAt < t);
    if (from >= 0) for (let i = Math.max(from, READ_LIMIT); i < Math.min(from + BEFORE_START, solves.length); i++) want.add(i);
  }
  return [...want].sort((a, b) => a - b).map((i) => solves[i]);
}

/** The solves that count, newest first; `leftOut`: instead those that do not, a set that was slow on purpose looks for its own there. */
export function coachSolves(leftOut = false): SolveRecord[] {
  const out = new Set(getSessions().filter((s) => s.name === CUSTOM_SCRAMBLES_SESSION_NAME || s.moveCountOnly).map((s) => s.id));
  return getSolves()
    .filter((s) => s.method === "CFOP" && !s.isDNF && !!s.excluded === leftOut && s.moves.length > 0 && !out.has(s.sessionId) && solveEndedAt(s) !== null)
    .sort((a, b) => b.endedAt - a.endedAt);
}
/** A solve's row: kept, or read now. For the few solves of a block. */
export function rowOfSolve(record: SolveRecord): CoachRow | null {
  const hit = rows.get(record.id);
  if (hit !== undefined) return hit;
  const r = read(record);
  save();
  return r;
}

let lastNotify = 0;
function slice(): void {
  running = false;
  if (!users || paused) return;
  const first = queue.length > 0 || !!lengths;
  const until = performance.now() + SLICE_MS;
  while (performance.now() < until) {
    if (warm) {
      if (warm.next().done) warm = null;
      continue;
    }
    if (lengths && !queue.length) {
      if (lengths.next().done) lengths = null;
      continue;
    }
    const next = queue.shift() ?? later.shift();
    if (!next) break;
    if (!rows.has(next.id)) read(next);
  }
  if (!queue.length && (first || !later.length)) {
    save();
    notify();
  }
  // the older ones say so once, at the end: every message makes the page work everything out again
  if (queue.length && Date.now() - lastNotify > NOTIFY_MS) {
    lastNotify = Date.now();
    save();
    notify();
  }
  schedule();
}
/** Without solves there is nothing to ask about. */
const needsLengths = () => !!lengths && solves.length > 0;
let paused = false;
/** Nothing is read while a solve is running (services/planAhead reads behind the Solve page). */
export function pauseCoachData(on: boolean): void {
  paused = on;
  schedule();
}
function schedule(): void {
  if (running || paused || !users || !(queue.length || later.length || needsLengths())) return;
  running = true;
  // a timer, not requestIdleCallback: this page has nothing better to do, and 12 ms leave every frame its room
  setTimeout(slice, 4);
}

let solves: SolveRecord[] = [];
/** The history changed (a solve, an import, a deletion): look again what is to be read. */
export function refreshCoachData(): void {
  if (!users) return;
  void Promise.all([load(), loadSolveTracks()]).then(() => {
    if (!users) return;
    solves = coachSolves();
    const newest = solves.slice(0, READ_LIMIT);
    queue = newest.filter((s) => !rows.has(s.id));
    total = newest.length;
    later = olderToRead(solves, Date.now(), startsOf()).filter((s) => !rows.has(s.id));
    if (queue.length + later.length >= WARM_FROM) warm ??= warmMatchers();
    ready = true;
    notify();
    schedule();
  });
}
let ready = false;

/** A Coach page is open: read what is missing. `starts`: when what is looked back on was begun. Returns the end of it. */
export function openCoachData(starts: () => number[] = () => []): () => void {
  users++;
  startsOf = starts;
  refreshCoachData();
  return () => {
    users--;
    if (users) return;
    queue = [];
    later = [];
    ready = false;
    save();
  };
}

export interface CoachSnapshot {
  /** False: nothing is known yet (the first moment). */
  ready: boolean;
  /** Solves read, of those to read. */
  done: number;
  total: number;
  /** Newest first, one population (mainRows). */
  rows: CoachRow[];
  /** The same and the older ones read for the review. */
  all: CoachRow[];
  /** False: older ones are still being read. */
  allRead: boolean;
  /** Of the solves read: those whose turns could not be made out. */
  unreadable: number;
  /** Every timed solve of that population, oldest first. */
  times: { at: number; ms: number }[];
}
let snapshot: CoachSnapshot | null = null;
export function coachSnapshot(): CoachSnapshot {
  if (snapshot) return snapshot;
  const newest = solves.slice(0, READ_LIMIT);
  const have = newest.flatMap((s) => rows.get(s.id) ?? []);
  const unreadable = newest.filter((s) => rows.get(s.id) === null).length;
  const main = mainRows(have);
  const pop = main[0]?.pop;
  const all = later.length || solves.length <= READ_LIMIT ? main : mainRows(solves.flatMap((s) => rows.get(s.id) ?? []));
  const times = pop
    ? solves
        .filter((s) => populationOf(s, currentBoundaries(s)) === pop)
        .map((s) => ({ at: s.endedAt, ms: s.timeMs }))
        .reverse()
    : [];
  return (snapshot = { ready, done: total - Math.max(queue.length, needsLengths() ? 1 : 0), total, rows: main, all, allRead: !later.length, unreadable, times });
}
export const coachDataVersion = () => version;
