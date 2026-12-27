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
 *   caseShown(id, slot)    a case's position, the way to do it, and the own way
 *                          where there is one, as held, for a StepPlayer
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

import { type Frame, type State, formatAlg, simplify, solvedState, toFaceTurns, view } from "@wodzik/cubecore/core";
import { currentBoundaries } from "../hooks/useSolveInsights";
import { type Example, type F2lRow, type RawF2l, ROW_VERSION, type Source, exampleOf, rawOfAttempt, rawOfSolve, rowOf } from "../logic/f2lPatterns/rows";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { algEffort } from "../logic/crossCoach/algEffort";
import { NOTICEABLE } from "../logic/crossCoach/effort";
import { clearlyBetter, goodSolution, positionOf, solves, turnedBy, withAuf } from "../logic/f2lPatterns/good";
import { type Goal, type Report, type SetResult, WINDOW, type WeakCase, patterns, setResult } from "../logic/f2lPatterns/patterns";
import { statementText } from "../logic/f2lPatterns/words";
import type { GoodWay } from "../logic/f2lDrills/read";
import { pairText } from "../logic/insights/f2lAlgs";
import type { PairSlot } from "../logic/lookahead/turns";
import { SLOT_SUBGROUP } from "../logic/solveCases";
import { frameForBottom } from "../logic/trainerCatalog";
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
const turnsOfAlg = (alg: string) => formatAlg(simplify(toFaceTurns(alg.replace(/[()]/g, " ")).moves)).split(" ").filter(Boolean);
export function knownWays(): ReadonlySet<string> {
  const now = algsFingerprint();
  if (known?.key === now) return known.ways;
  const ways = new Set<string>();
  for (const sub of Object.values(SLOT_SUBGROUP))
    for (const c of getSubgroupCases("f2l", sub))
      for (const v of c.algList)
        try {
          const turns = turnsOfAlg(v.alg);
          // letters are the cross frame's: held another way round it is the same algorithm
          if (turns.length <= LONGEST) for (let y = 0; y < 4; y++) ways.add(pairText(turnedBy(turns, y)));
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
    .filter((a) => a.type === "lookahead" && !a.isDNF && a.caseState && (a.pace || a.shown?.length))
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

/** The algorithm to practise a weak case with: the way the patterns show for it. */
export function betterWayOf(caseId: string): string | undefined {
  const w = weakCase(caseId);
  return w ? caseShown(caseId, w.slot, w)?.variantId : undefined;
}

/** The newest tries of the drill against what they were for. */
export function setResultOf(goal: Goal, attempts: readonly TrainerAttempt[]): SetResult {
  const read = [...attempts].reverse().flatMap((a) => {
    const raw = rawOfAttempt(a);
    return (raw && rowOf(raw, knownWays())) ?? [];
  });
  return setResult(goal, read);
}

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
    const raw = rawOf(item);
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
