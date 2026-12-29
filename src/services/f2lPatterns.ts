/**
 * "Your F2L patterns": what the lookahead drill's tries and the timed solves
 * show together. For any page (the drill's own, Coach, Solve):
 *
 *   openF2lPatterns()      reads what is missing while a page wants it, in a
 *                          worker; returns the end of it. In React:
 *                          hooks/useF2lPatterns, which does this and returns
 *                          the snapshot.
 *   refreshF2lPatterns()   after a new try or solve
 *   onF2lPatterns(fn)      told when the snapshot is another one
 *   f2lPatternsSnapshot()  { ready, done, total, report }; until all is read
 *                          the report is an empty one, and `reading` true:
 *     report.statements    at most three, by cost in turns an F2L. In words,
 *                          with the entry that trains it:
 *                          logic/f2lPatterns/words `statementText(s)`
 *     report.weak          the cases without a good solution
 *     report.slots         per source and slot: pairs, stops, lost, broke
 *     report.efficiency    turns an F2L against good solutions, and the trend
 *     report.enough/more   fewer than 10 F2Ls: how many are missing. Never
 *                          read a habit out of the counts yourself: a statement
 *                          is there only when it is more than chance.
 *   pauseF2lPatterns(on)   nothing is read while a solve is running. A
 *                          session's running clock is seen without it.
 *   caseShown(id, slot)    a case's position, the way to do it, and the own way
 *                          where there is one, as held, for a StepPlayer
 *   knownWays()            every F2L algorithm of the app's sets as text
 *
 * Reading an F2L takes 4 ms, at times 80, so each is read once, in a worker,
 * and kept as a small row (logic/f2lPatterns/rows) in an IndexedDB database of
 * its own. That is a cache: a row says what it was made from (`key`) and is
 * read again when that changes, not in backups, safe to delete, in memory only
 * where there is no IndexedDB. What is read is saved every NOTIFY_MS, so a
 * reload half way goes on from there. Stored tries and solves are only ever
 * read. Nothing runs while no page has it open. Without a worker the page does
 * it itself, in slices of SLICE_MS. Measured: docs/speed.md.
 *
 * Which solves count: the coach's and those for the cross (caseSolves). Which tries: every finished
 * try of the lookahead drill.
 */

import { type Frame, type State, solvedState, view } from "@wodzik/cubecore/core";
import { currentBoundaries } from "../hooks/useSolveInsights";
import { type Example, type F2lRow, type RawF2l, ROW_VERSION, type Source, exampleOf, rawOfAttempt, rowOf } from "../logic/f2lPatterns/rows";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { algEffort } from "../logic/crossCoach/algEffort";
import { NOTICEABLE } from "../logic/crossCoach/effort";
import { clearlyBetter, goodSolution, positionOf, solves, withAuf } from "../logic/f2lPatterns/good";
import { type Goal, type Report, type SetResult, WINDOW, type WeakCase, patterns, setResult } from "../logic/f2lPatterns/patterns";
import { type Answer, type Asked, type ToRead, rawOf, reader, turnsOfAlg, waysOf } from "../logic/f2lPatterns/reading";
import type { GoodWay } from "../logic/f2lDrills/read";
import { pairText } from "../logic/insights/f2lAlgs";
import type { PairSlot } from "../logic/lookahead/turns";
import { SLOT_SUBGROUP } from "../logic/solveCases";
import { frameForBottom } from "../logic/trainerCatalog";
import type { SolveRecord } from "../types/solve";
import { type InsideStop, insideStop } from "../logic/lookahead/insideStop";
import type { TrainerAttempt } from "../types/trainer";
import { getSubgroupCases } from "./algGroupRegistry";
import { attemptRunning } from "./attemptState";
import { caseSolves, rowOfSolve } from "./coachData";
import { algsFingerprint } from "./insightStore";
import { heldSolve, loadSolveTracks, rotationSpansOf } from "./solveTracks";
import { getTrainerAttempts } from "./trainerStore";

/** The page's own part of it, at a time. */
const SLICE_MS = 8;
/** F2Ls sent at once: what a pause has to wait for. */
const BATCH = 4;
/** Someone is solving: looked at again. */
const LOOK_MS = 500;
/** Rows of records no longer looked at that may stay. */
const SPARE_ROWS = 500;
/** The worker is let go this long after the last page that wanted it. */
const WORKER_REST_MS = 30_000;
/** How often a longer reading tells the page. */
const NOTIFY_MS = 600;
const DB = "nact_f2l_patterns";
const STORE = "rows";

export interface F2lPatternsSnapshot {
  /** False: nothing is known yet (the first moment). */
  ready: boolean;
  /** Not all is read yet: `report` is empty, and nothing may be said from it but how far it is. */
  reading: boolean;
  /** F2Ls read, of those to read. */
  done: number;
  total: number;
  report: Report;
}

type Item = { src: "drill"; record: TrainerAttempt } | { src: "solve"; record: SolveRecord };

let rows = new Map<string, F2lRow | null>();
let key = "";
let loaded: Promise<void> | null = null;
let items: Item[] = [];
let queue: Item[] = [];
/** What all of `items` show; null: not worked out yet. */
let report: Report | null = null;
let reportFor = "";
let unsaved: [string, F2lRow | null][] = [];
let users = 0;
let paused = false;
let ready = false;
const EMPTY = patterns([]);
let snapshot: F2lPatternsSnapshot | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  snapshot = null;
  for (const l of [...listeners]) l();
}
export function onF2lPatterns(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ─── the algorithms ───

let known: { key: string; ways: ReadonlySet<string> } | null = null;
const allAlgs = (): string[] => Object.values(SLOT_SUBGROUP).flatMap((sub) => getSubgroupCases("f2l", sub).flatMap((c) => c.algList.map((v) => v.alg)));
export function knownWays(): ReadonlySet<string> {
  const now = algsFingerprint();
  if (known?.key !== now) known = { key: now, ways: waysOf(allAlgs()) };
  return known.ways;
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
    // a cache: read again next time
  }
}
interface Kept {
  key: string;
  row: F2lRow | null;
}
function save(): void {
  if (!unsaved.length) return;
  const [list, madeFrom] = [unsaved, key];
  unsaved = [];
  void write((s) => list.forEach(([id, row]) => s.put({ key: madeFrom, row } satisfies Kept, id)));
}
const keyNow = () => `${ROW_VERSION}|${algsFingerprint()}`;
/** What was kept, if it is still made the same way. */
function load(): Promise<void> {
  const now = keyNow();
  if (loaded && now === key) return loaded;
  save();
  key = now;
  rows = new Map();
  loaded = (async () => {
    const all = await readAll();
    if (key !== now) return;
    // Each by itself: an older version of the site in another tab may have written its own among them.
    // The others go, with them the key of the versions that had one for all: such a version then reads anew as well.
    const old: string[] = [];
    for (const [id, r] of all)
      if ((r as Kept | null)?.key !== now) old.push(id);
      else if (!rows.has(id)) rows.set(id, (r as Kept).row);
    if (old.length) void write((s) => old.forEach((id) => s.delete(id)));
  })();
  return loaded;
}

// ─── reading ───

const toRead = (i: Item): ToRead => (i.src === "drill" ? i : { ...i, record: heldSolve(i.record), boundaries: currentBoundaries(i.record), spans: rotationSpansOf(i.record) });

let worker: Worker | null = null;
/** The worker could not be loaded or broke: the page does it. */
let alone = typeof Worker === "undefined" || typeof window === "undefined";
/** The algorithms the reader knows. */
let told = "";
let asked = 0;
/** What is being worked on; an answer to anything else is an old one. */
let pending: { id: number; key: string; items: Item[]; whole: boolean[] } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let rest: ReturnType<typeof setTimeout> | undefined;
const answerHere = reader();

function ask(a: Asked): void {
  if (!alone && !worker)
    try {
      worker = new Worker(new URL("./f2lPatterns.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<Answer>) => answered(e.data);
      worker.onerror = (e) => {
        e.preventDefault();
        withoutWorker();
      };
    } catch {
      return withoutWorker();
    }
  if (worker) worker.postMessage(a);
  else answered(answerHere(a));
}
function withoutWorker(): void {
  worker?.terminate();
  worker = null;
  alone = true;
  told = "";
  if (pending) queue = [...pending.items, ...queue];
  pending = null;
  schedule();
}

let lastNotify = 0;
function answered(a: Answer): void {
  if (a.id !== pending?.id) return;
  const { items: read, whole, key: madeFrom } = pending;
  pending = null;
  // the algorithms were changed while it was read: `refreshF2lPatterns` asks anew
  if (madeFrom !== key) return schedule();
  if (a.ways && known?.key !== algsFingerprint() && madeFrom === keyNow()) known = { key: algsFingerprint(), ways: new Set(a.ways) };
  if (a.report) report = a.report;
  a.rows?.forEach((row, i) => {
    const id = read[i].record.id;
    rows.set(id, row);
    if (whole[i]) unsaved.push([id, row]);
  });
  if (a.report || Date.now() - lastNotify > NOTIFY_MS) {
    lastNotify = Date.now();
    save();
    notify();
  }
  schedule();
}

/** A solve for the cross: its first pair could be planned as long as wanted, so how soon it came is no habit. */
const withoutFirstWait = (row: F2lRow | null | undefined): F2lRow | null | undefined => row && { ...row, pairs: row.pairs.map((p, i) => (i ? p : { ...p, wait: null })) };

/** The next question: some F2Ls, or, when all are read, what they show together. */
function step(): void {
  timer = undefined;
  if (pending || !users || !ready || paused) return;
  if (attemptRunning()) {
    timer = setTimeout(step, LOOK_MS);
    return;
  }
  const id = ++asked;
  const batch: ToRead[] = [];
  const until = performance.now() + SLICE_MS;
  // alone one at a time: the reading is then the page's work as well
  while (queue.length && batch.length < (alone ? 1 : BATCH) && performance.now() < until) {
    const next = queue.shift()!;
    if (rows.has(next.record.id)) continue;
    try {
      batch.push(toRead(next));
    } catch {
      rows.set(next.record.id, null);
    }
  }
  if (batch.length) {
    // read without its rotations (they are still loading): not for good
    pending = { id, key, items: batch, whole: batch.map((i) => i.src === "drill" || i.spans !== undefined) };
    const algs = told === key ? undefined : allAlgs();
    told = key;
    return ask({ id, ...(algs && { algs }), read: batch });
  }
  if (queue.length) return schedule();
  if (report) return;
  save();
  const all = items.flatMap((i) => (i.src === "solve" && i.record.crossPractice ? withoutFirstWait(rows.get(i.record.id)) : rows.get(i.record.id)) ?? []);
  if (!all.length) {
    report = EMPTY;
    return notify();
  }
  pending = { id, key, items: [], whole: [] };
  ask({ id, report: all });
}
function schedule(): void {
  if (timer !== undefined || pending || paused || !users || !ready || (!queue.length && report)) return;
  timer = setTimeout(step, alone ? 4 : 0);
}
export function pauseF2lPatterns(on: boolean): void {
  paused = on;
  schedule();
}

/** The newest of each source. */
function wanted(): Item[] {
  const drills = getTrainerAttempts()
    .filter((a) => a.type === "lookahead" && !a.isDNF && a.caseState && (a.pace || a.shown?.length))
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, WINDOW.drill)
    .map((record): Item => ({ src: "drill", record }));
  return [...drills, ...caseSolves().slice(0, WINDOW.solve).map((record): Item => ({ src: "solve", record }))];
}

/** Rows of solves long past, or deleted. */
function forgetOld(): void {
  if (rows.size <= items.length + SPARE_ROWS) return;
  const keep = new Set(items.map((i) => i.record.id));
  const old = [...rows.keys()].filter((id) => !keep.has(id));
  for (const id of old) rows.delete(id);
  void write((s) => old.forEach((id) => s.delete(id)));
}

/** A try or a solve more, an import, a deletion: look again. */
export function refreshF2lPatterns(): void {
  if (!users) return;
  // (without the tracks or the cache it is read all the same: the coach's plan waits for this)
  void Promise.allSettled([load(), loadSolveTracks()]).then(() => {
    if (!users) return;
    items = wanted();
    queue = items.filter((i) => !rows.has(i.record.id));
    const of = [key, ...items.map((i) => i.record.id)].join("|");
    if (of !== reportFor) report = null;
    reportFor = of;
    // (what is being read is asked for once more, its answer dropped)
    pending = null;
    forgetOld();
    ready = true;
    notify();
    schedule();
  });
}

/** A page wants the patterns: read what is missing. Returns the end of it. */
export function openF2lPatterns(): () => void {
  users++;
  refreshF2lPatterns();
  let open = true;
  return () => {
    if (!open) return;
    open = false;
    if (--users) return;
    // half read is not read
    if (!f2lPatternsRead()) ready = false;
    queue = [];
    pending = null;
    clearTimeout(timer);
    timer = undefined;
    save();
    clearTimeout(rest);
    rest = setTimeout(() => {
      if (users) return;
      worker?.terminate();
      worker = null;
      if (!alone) told = "";
    }, WORKER_REST_MS);
    // (a test ends without waiting for it)
    (rest as { unref?: () => void }).unref?.();
  };
}

export function f2lPatternsSnapshot(): F2lPatternsSnapshot {
  const left = queue.length + (pending?.items.length ?? 0);
  return (snapshot ??= { ready, reading: !f2lPatternsRead(), done: items.length - left, total: items.length, report: f2lPatternsRead() ? report! : EMPTY });
}

/** All is read. What is said must not change a moment later, so whoever says something waits for it. */
export const f2lPatternsRead = (): boolean => ready && !queue.length && report !== null;
export const f2lReport = (): Report | null => (f2lPatternsRead() ? f2lPatternsSnapshot().report : null);

// ─── what they lead to ───

/** The algorithm to practise a weak case with: the way the patterns show for it. */
export function betterWayOf(caseId: string): string | undefined {
  const w = weakCase(caseId);
  return w ? caseShown(caseId, w.slot, w)?.variantId : undefined;
}

/** The newest tries of the drill against what they were for. */
export function setResultOf(goal: Goal, attempts: readonly TrainerAttempt[]): SetResult {
  const read = [...attempts].reverse().flatMap((a) => {
    const kept = rows.get(a.id);
    if (kept) return kept;
    const raw = rawOfAttempt(a);
    return (raw && rowOf(raw, knownWays())) ?? [];
  });
  return setResult(goal, read);
}

/** The stop inside a pair a solve was missed for, and what to do about it; null: it cannot be read. */
export function insideStopOf(record: SolveRecord): InsideStop | null {
  try {
    const stops = rowOfSolve(record)?.pairs.map((p) => p.stop ?? 0) ?? [];
    const ms = Math.max(0, ...stops);
    const raw = ms > 0 ? rawOf(toRead({ src: "solve", record })) : null;
    return raw && insideStop(raw, { pair: stops.indexOf(ms) + 1, ms, known: knownWays(), halting: haltingCases() });
  } catch {
    return null;
  }
}
/** The cases this solver often stops in, as far as that is known. */
export const haltingCases = (): string[] => f2lReport()?.halts?.cases.map((c) => c.caseId) ?? [];

/** A case as it is shown: the position, and the way to do it. */
export interface CaseExample extends Example {
  /** The own way is as good as any: nothing is set against it. */
  ownFine: boolean;
  /** This algorithm of the case, in the drill's sets, is the way to practise: the good one, or the own one where that is fine. */
  variantId?: string;
  /** `better` as it is turned (a wide turn, a rotation), the U turn before it included. */
  written: string;
}
/**
 * The way recommended for the slot as it was held (the one for a front slot is
 * no good for the same pair at the back). The algorithm the user has chosen
 * for the case stands in for it where it is as easy: they know it already.
 * `clearlyBetter` decides only whether the own way is set against it.
 */
function shown(ex: Example, slot: PairSlot): CaseExample | null {
  const good = goodSolution(ex.setup, slot);
  if (!good) return null;
  const ownFine = ex.own.length > 0 && !clearlyBetter(good, ex.own);
  const best: CaseExample = { ...ex, ownFine, better: good.tokens, written: good.written };
  const c = good.caseId ? getSubgroupCases("f2l", SLOT_SUBGROUP[slot]).find((x) => x.name === good.caseId) : undefined;
  if (!c) return best;
  const first = getDefaultVariant(c);
  const text = pairText(good.tokens);
  const own = pairText(ex.own);
  let found: CaseExample | null = null;
  for (const v of [...(first ? [first] : []), ...c.algList]) {
    try {
      const turns = pairText(turnsOfAlg(v.alg));
      if (ownFine && turns === own) return { ...(found ?? best), variantId: v.id };
      if (found) continue;
      const mine = v === first;
      if (!mine && turns !== text) continue;
      for (const auf of ["", "U", "U2", "U'"]) {
        const written = withAuf(auf, v.alg.replace(/[()]/g, " "));
        const better = turnsOfAlg(written);
        if (!solves(ex.setup, slot, better)) continue;
        const asEasy = !mine || (algEffort(written) <= algEffort(good.written) + NOTICEABLE && (ownFine || !ex.own.length || clearlyBetter({ ...good, tokens: better, turns: better.length, written }, ex.own)));
        if (asEasy) found = { ...best, better, variantId: v.id, written };
        if (found) break;
      }
    } catch {
      // not an algorithm
    }
  }
  return found ?? best;
}

/** The way recommended from a position as held; `own`: the turns made there, if any. For the F2L drills (logic/f2lDrills). */
export function goodWay(setup: State, slot: PairSlot, own: string[], frame: Frame): GoodWay | null {
  const s = shown({ setup, own, better: [], slot, frame }, slot);
  return s && { caseId: goodSolution(setup, slot)!.caseId, written: s.written, tokens: s.better };
}

/** One pair of a try or a solve; null: the record is gone, or no longer read the same way. */
export function exampleFor(e: { id: string; src: Source; slot: PairSlot }): CaseExample | null {
  const item = items.find((i) => i.record.id === e.id);
  if (!item) return null;
  try {
    const raw = rawOf(toRead(item));
    const ex = raw && exampleOf(raw, e.slot);
    return ex && shown(ex, ex.slot ?? e.slot);
  } catch {
    return null;
  }
}
/** The case by itself, white down and everything else done; null: no such case. */
export function plainCase(caseId: string, slot: PairSlot): CaseExample | null {
  const frame = frameForBottom("U");
  const setup = positionOf(caseId, slot, view(solvedState(), frame));
  return setup && shown({ setup, own: [], better: [], slot, frame }, slot);
}
/** The weak case of this name, once the patterns are read. */
export const weakCase = (caseId: string): WeakCase | null => f2lReport()?.weak.find((x) => x.caseId === caseId) ?? null;
/** What to show of a case: the solver's own try where there is one, else the case by itself. */
export function caseShown(caseId: string, slot: PairSlot, weak: WeakCase | null = weakCase(caseId)): CaseExample | null {
  return (weak && exampleFor(weak.example)) ?? plainCase(caseId, weak?.slot ?? slot);
}
