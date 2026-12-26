/**
 * "Your F2L patterns": what the lookahead drill's tries and the timed solves
 * show together. For any page (the drill's own, Coach, Solve):
 *
 *   openF2lPatterns()      reads what is missing while a page wants it, in
 *                          slices of SLICE_MS; returns the end of it. In React:
 *                          hooks/useF2lPatterns, which does this and returns
 *                          the snapshot.
 *   refreshF2lPatterns()   after a new try or solve
 *   onF2lPatterns(fn)      told when the snapshot is another one
 *   f2lPatternsSnapshot()  { ready, done, total, report }:
 *     report.statements    at most three, by cost in turns an F2L. In words,
 *                          with the entry that trains it:
 *                          logic/f2lPatterns/words `statementText(s)`
 *     report.weak          the cases without a good solution
 *     report.slots         per source and slot: pairs, stops, lost, broke
 *     report.efficiency    turns an F2L against good solutions, and the trend
 *     report.enough/more   fewer than 10 F2Ls: how many are missing. Never
 *                          read a habit out of the counts yourself: a statement
 *                          is there only when it is more than chance.
 *   pauseF2lPatterns(on)   nothing is read while a solve is running
 *   topF2lFinding()        what stands out most, for the Solve page's summary
 *   exampleFor(e)          a weak case's own usual way against a better one,
 *                          as held, for a StepPlayer
 *   knownWays()            every F2L algorithm of the app's sets as text
 *
 * Reading an F2L takes a few ms, so each is read once and kept as a small row
 * (logic/f2lPatterns/rows) in an IndexedDB database of its own. That is a cache:
 * dropped whole when what a row is made from changes, not in backups, safe to
 * delete, in memory only where there is no IndexedDB. Stored tries and solves
 * are only ever read. Nothing runs while no page has it open.
 *
 * Which solves count: the coach's (coachSolves). Which tries: every finished
 * try of the lookahead drill.
 */

import { formatAlg, toFaceTurns } from "@wodzik/cubecore/core";
import { currentBoundaries } from "../hooks/useSolveInsights";
import { type Example, type F2lRow, type RawF2l, ROW_VERSION, type Source, exampleOf, rawOfAttempt, rawOfSolve, rowOf } from "../logic/f2lPatterns/rows";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { algEffort } from "../logic/crossCoach/algEffort";
import { NOTICEABLE } from "../logic/crossCoach/effort";
import { clearlyBetter, goodSolution, solves, withAuf } from "../logic/f2lPatterns/good";
import { type Goal, type Report, type SetResult, WINDOW, patterns, setResult } from "../logic/f2lPatterns/patterns";
import { statementText } from "../logic/f2lPatterns/words";
import { pairText } from "../logic/insights/f2lAlgs";
import type { PairSlot } from "../logic/lookahead/turns";
import { SLOT_SUBGROUP } from "../logic/solveCases";
import type { Finding } from "../logic/solveFeedback/session";
import type { SolveRecord } from "../types/solve";
import type { TrainerAttempt } from "../types/trainer";
import { getSubgroupCases } from "./algGroupRegistry";
import { coachSolves } from "./coachData";
import { algsFingerprint } from "./insightStore";
import { loadSolveTracks, rotationSpansOf } from "./solveTracks";
import { getTrainerAttempts } from "./trainerStore";

const SLICE_MS = 12;
/** How often a longer reading tells the page. */
const NOTIFY_MS = 600;
const DB = "nact_f2l_patterns";
const STORE = "rows";
const KEY_ID = "\u0000key";

export interface F2lPatternsSnapshot {
  /** False: nothing is known yet (the first moment). */
  ready: boolean;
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
let unsaved: [string, F2lRow | null][] = [];
let users = 0;
let running = false;
let paused = false;
let ready = false;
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

/** Longer ones are no F2L algorithm but a joke, or a mistyped one. */
const LONGEST = 14;
let known: { key: string; ways: Set<string> } | null = null;
const turnsOfAlg = (alg: string) => formatAlg(toFaceTurns(alg.replace(/[()]/g, " ")).moves).split(" ").filter(Boolean);
export function knownWays(): ReadonlySet<string> {
  const now = algsFingerprint();
  if (known?.key === now) return known.ways;
  const ways = new Set<string>();
  for (const sub of Object.values(SLOT_SUBGROUP))
    for (const c of getSubgroupCases("f2l", sub))
      for (const v of c.algList)
        try {
          const turns = turnsOfAlg(v.alg);
          if (turns.length <= LONGEST) ways.add(pairText(turns));
        } catch {
          // not an algorithm
        }
  known = { key: now, ways };
  return ways;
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
function save(): void {
  if (!unsaved.length) return;
  const list = unsaved;
  unsaved = [];
  void write((s) => list.forEach(([id, r]) => s.put(r, id)));
}
/** What was kept, if it is still made the same way. */
function load(): Promise<void> {
  const now = `${ROW_VERSION}|${algsFingerprint()}`;
  if (loaded && now === key) return loaded;
  key = now;
  rows = new Map();
  unsaved = [];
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
    for (const [id, r] of all) if (!rows.has(id)) rows.set(id, r as F2lRow | null);
  })();
  return loaded;
}

// ─── reading ───

const rawOf = (i: Item): RawF2l | null => (i.src === "drill" ? rawOfAttempt(i.record) : rawOfSolve(i.record, currentBoundaries(i.record), rotationSpansOf(i.record)));
function read(item: Item): void {
  let row: F2lRow | null = null;
  try {
    const raw = rawOf(item);
    row = raw && rowOf(raw, knownWays());
  } catch {
    row = null;
  }
  rows.set(item.record.id, row);
  // read without its rotations (they are still loading): not for good
  if (item.src === "drill" || rotationSpansOf(item.record) !== undefined) unsaved.push([item.record.id, row]);
}

let lastNotify = 0;
function slice(): void {
  running = false;
  if (!users || paused) return;
  const until = performance.now() + SLICE_MS;
  while (queue.length && performance.now() < until) {
    const next = queue.shift()!;
    if (!rows.has(next.record.id)) read(next);
  }
  if (!queue.length || Date.now() - lastNotify > NOTIFY_MS) {
    lastNotify = Date.now();
    save();
    notify();
  }
  schedule();
}
function schedule(): void {
  if (running || paused || !users || !queue.length) return;
  running = true;
  setTimeout(slice, 4);
}
export function pauseF2lPatterns(on: boolean): void {
  paused = on;
  schedule();
}

/** The newest of each source. */
function wanted(): Item[] {
  const drills = getTrainerAttempts()
    .filter((a) => a.type === "lookahead" && !a.isDNF && a.caseState && a.pace)
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, WINDOW.drill)
    .map((record): Item => ({ src: "drill", record }));
  return [...drills, ...coachSolves().slice(0, WINDOW.solve).map((record): Item => ({ src: "solve", record }))];
}

/** A try or a solve more, an import, a deletion: look again. */
export function refreshF2lPatterns(): void {
  if (!users) return;
  // (without the tracks or the cache it is read all the same: the coach's plan waits for this)
  void Promise.allSettled([load(), loadSolveTracks()]).then(() => {
    if (!users) return;
    items = wanted();
    queue = items.filter((i) => !rows.has(i.record.id));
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
    if (queue.length) ready = false;
    queue = [];
    save();
  };
}

export function f2lPatternsSnapshot(): F2lPatternsSnapshot {
  return (snapshot ??= { ready, done: items.length - queue.length, total: items.length, report: patterns(items.flatMap((i) => rows.get(i.record.id) ?? [])) });
}

/** All is read. What is said must not change a moment later, so whoever says something waits for it. */
export const f2lPatternsRead = (): boolean => ready && !queue.length;
export const f2lReport = (): Report | null => (f2lPatternsRead() ? f2lPatternsSnapshot().report : null);

// ─── what they lead to ───

/**
 * What stands out most in F2L. The beat is the drill's own matter. A pattern
 * the Solve page has a topic for goes by that topic's name (TopicId), so the
 * same thing is not said a second time after the next solve.
 */
export function topF2lFinding(): Finding | null {
  const s = f2lReport()?.statements.find((x) => x.type !== "pace");
  if (!s) return null;
  const { line, how } = statementText(s);
  const id = how.id === "first-pair" ? "first_pair" : s.type === "waste" ? "mistake" : `f2l:${how.id}`;
  return { id, what: line, how, goal: id === "first_pair" ? "first_pair" : null };
}

/** The algorithm to practise a weak case with: the better way the patterns show for it. */
export function betterWayOf(caseId: string): string | undefined {
  const w = f2lReport()?.weak.find((x) => x.caseId === caseId);
  return w && exampleFor(w.example, caseId)?.variantId;
}

/** The newest tries of the drill against what they were for. */
export function setResultOf(goal: Goal, attempts: readonly TrainerAttempt[]): SetResult {
  const read = [...attempts].reverse().flatMap((a) => {
    const raw = rawOfAttempt(a);
    return (raw && rowOf(raw, knownWays())) ?? [];
  });
  return setResult(goal, read);
}

export interface CaseExample extends Example {
  /** The better way is this algorithm of the case, in the drill's sets. */
  variantId?: string;
  /** … as it is turned (a wide turn, a rotation), the U turn before it included. */
  written?: string;
}
/**
 * The better way for the slot as it was held (the way recommended for a front
 * slot is no good for the same pair at the back). The algorithm the user has
 * chosen for the case stands in for it where it is as easy: they know it
 * already. Null: the own way was fine, there is nothing better to show.
 */
function betterWay(ex: Example, slot: PairSlot): CaseExample | null {
  const good = goodSolution(ex.setup, slot);
  if (!good || !clearlyBetter(good, ex.own)) return null;
  const best = { ...ex, better: good.tokens, written: good.written };
  const c = good.caseId ? getSubgroupCases("f2l", SLOT_SUBGROUP[slot]).find((x) => x.name === good.caseId) : undefined;
  if (!c) return best;
  const first = getDefaultVariant(c);
  const text = pairText(good.tokens);
  for (const v of [...(first ? [first] : []), ...c.algList]) {
    try {
      const mine = v === first;
      if (!mine && pairText(turnsOfAlg(v.alg)) !== text) continue;
      for (const auf of ["", "U", "U2", "U'"]) {
        const written = withAuf(auf, v.alg.replace(/[()]/g, " "));
        const better = turnsOfAlg(written);
        if (!solves(ex.setup, slot, better)) continue;
        const fine = !mine || (algEffort(written) <= algEffort(good.written) + NOTICEABLE && clearlyBetter({ ...good, tokens: better, turns: better.length, written }, ex.own));
        if (fine) return { ...ex, better, variantId: v.id, written };
      }
    } catch {
      // not an algorithm
    }
  }
  return best;
}

/** Null: the record is gone, or no longer read the same way, or the own way was as good as any. The case is read from the position; `_caseId` is not needed any more. */
export function exampleFor(e: { id: string; src: Source; slot: PairSlot }, _caseId?: string): CaseExample | null {
  const item = items.find((i) => i.record.id === e.id);
  if (!item) return null;
  try {
    const raw = rawOf(item);
    const ex = raw && exampleOf(raw, e.slot);
    return ex && betterWay(ex, ex.slot ?? e.slot);
  } catch {
    return null;
  }
}
