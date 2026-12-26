/**
 * The coach's rows (logic/coach/rows): every solve read once, a few hundred
 * bytes each, kept so that a history of thousands opens at once.
 *
 * Reading a solve means replaying it and finding its cases, a few ms. So the
 * first visit reads the newest READ_LIMIT in short slices between which the
 * page can draw and react (`done` / `total` say how far it is), only while a
 * Coach page is open (`openCoachData`), never while a solve is timed.
 *
 * Kept in an IndexedDB database of its own, not in localStorage: that is
 * nearly full of solves, and what does not fit there costs the user solves.
 * It is a cache: dropped whole when what a row is made from changes (KEY),
 * not in backups, safe to delete. Without IndexedDB it lives in memory.
 *
 * Which solves count: those that count for the insights' baselines (not the
 * Custom Scrambles session, not move-count-only ones), without DNFs.
 */

import { computeFacts, populationOf } from "../logic/insights/facts";
import { INSIGHTS_VERSION } from "../logic/insights/types";
import { STAGES_VERSION } from "../logic/stageDetection/lastLayerShared";
import { warmMatchers } from "../logic/solveCases";
import { mainRows, rowOf } from "../logic/coach/rows";
import { type CoachRow, ROW_VERSION } from "../logic/coach/types";
import type { SolveRecord } from "../types/solve";
import { currentBoundaries } from "../hooks/useSolveInsights";
import { algsFingerprint, getFacts } from "./insightStore";
import { loadSolveTracks, rotationSpansOf } from "./solveTracks";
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
let warm: Generator<void> | null = null;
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

function read(record: SolveRecord): CoachRow | null {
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

/** The solves that count, newest first. */
export function coachSolves(): SolveRecord[] {
  const out = new Set(getSessions().filter((s) => s.name === CUSTOM_SCRAMBLES_SESSION_NAME || s.moveCountOnly).map((s) => s.id));
  return getSolves()
    .filter((s) => s.method === "CFOP" && !s.isDNF && s.moves.length > 0 && !out.has(s.sessionId) && solveEndedAt(s) !== null)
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
  if (!users) return;
  const until = performance.now() + SLICE_MS;
  while (performance.now() < until) {
    if (warm) {
      if (warm.next().done) warm = null;
      continue;
    }
    const next = queue.shift();
    if (!next) break;
    if (!rows.has(next.id)) read(next);
  }
  if (!queue.length) {
    save();
    notify();
    return;
  }
  if (Date.now() - lastNotify > NOTIFY_MS) {
    lastNotify = Date.now();
    save();
    notify();
  }
  schedule();
}
function schedule(): void {
  if (running || !users || !queue.length) return;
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
    if (queue.length >= WARM_FROM) warm ??= warmMatchers();
    ready = true;
    notify();
    schedule();
  });
}
let ready = false;

/** A Coach page is open: read what is missing. Returns the end of it. */
export function openCoachData(): () => void {
  users++;
  refreshCoachData();
  return () => {
    users--;
    if (users) return;
    queue = [];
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
  /** Every timed solve of that population, oldest first. */
  times: { at: number; ms: number }[];
}
let snapshot: CoachSnapshot | null = null;
export function coachSnapshot(): CoachSnapshot {
  if (snapshot) return snapshot;
  const have = solves.slice(0, READ_LIMIT).flatMap((s) => rows.get(s.id) ?? []);
  const main = mainRows(have);
  const pop = main[0]?.pop;
  const times = pop
    ? solves
        .filter((s) => populationOf(s, currentBoundaries(s)) === pop)
        .map((s) => ({ at: s.endedAt, ms: s.timeMs }))
        .reverse()
    : [];
  return (snapshot = { ready, done: total - queue.length, total, rows: main, times });
}
export const coachDataVersion = () => version;
