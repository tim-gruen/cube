/**
 * "My algorithms": which algorithm the user's solves show for every F2L, OLL
 * and PLL case (logic/myAlgs), kept up with new solves, and chosen in the
 * app's own sets, so that drills, hints and "follow on the cube" use what the
 * user really does. For a page: hooks/useMyAlgs.
 *
 * READING a solve takes about 10 ms, so it is done once and kept in an
 * IndexedDB database of its own (a cache: it can be thrown away). It is done
 * in slices, and never while a clock runs or the cube is being turned. What
 * the solves show together is worked out from all of them each time, by date:
 * two computers with the same solves come to the same result, whichever had
 * which solve first.
 *
 * CHOOSING goes through algOverlayStore `auto`, which is not the place for a
 * choice by hand: that one always wins, and no solve changes it. Nothing is
 * written unless it is another choice than before, and only when every solve
 * has been read. An algorithm the set does not have is added to the case.
 * `setChoosing(false)` takes all of it back.
 */

import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { SLOT_SUBGROUP } from "../logic/solveCases";
import { STAGES_VERSION } from "../logic/stageDetection/lastLayerShared";
import { currentBoundaries } from "../hooks/useSolveInsights";
import { type DatedUse, type LearnedCase, type Way, caseIdOf, learnSteps, setOf } from "../logic/myAlgs/learn";
import { type AlgUse, USE_VERSION, usesOf } from "../logic/myAlgs/read";
import { keyOfAlg } from "../logic/myAlgs/turns";
import type { Listed } from "../logic/myAlgs/writing";
import type { AlgorithmCase } from "../types/algorithm";
import type { SolveRecord } from "../types/solve";
import { getSubgroupCases, saveAutoChoices, undoHandChoice } from "./algGroupRegistry";
import { type AutoChoice, algorithmsVersion, autoVariantId, isAutoVariant } from "./algOverlayStore";
import { loadAlgGroup } from "./algorithmStore";
import { attemptRunning, betweenAttempts } from "./attemptState";
import { coachSolves } from "./coachData";
import { recordDb, solveRecords } from "./db";
import { heldSolve, loadSolveTracks, onSolveTracks, trackOf } from "./solveTracks";

/** Solves read, the newest. More would say nothing about today. */
export const READ_LIMIT = 2000;
/** The page's work at a time. */
const SLICE_MS = 10;
/** Between two slices: the page has other things to do. */
const REST_MS = 24;
/** How often it is looked whether there is a new solve, or whether the hands are free. */
const LOOK_MS = 2000;
const NOTIFY_MS = 500;
const DB = "nact_my_algs_uses";
const STORE = "uses";
const SETTING = "nact_my_algs";
/** Every set the solves say something about. */
const SETS: readonly (readonly [string, string?])[] = [["oll"], ["pll"], ...["f2l", "advanced-f2l"].flatMap((g) => ["front-right", "front-left", "back-left", "back-right"].map((s) => [g, s] as const))];

export interface MyAlgsSnapshot {
  /** False: not all is read yet, and `cases` is what was known before (perhaps nothing). */
  ready: boolean;
  done: number;
  total: number;
  /** By case id (logic/myAlgs/learn `caseIdOf`). */
  cases: ReadonlyMap<string, LearnedCase>;
  /** By case name: pairs whose slot is not known, solved without the gyroscope. */
  unplaced: ReadonlyMap<string, number>;
  /** The app chooses them in the sets. */
  choosing: boolean;
}

/** `whole`: with the track of a solve that has one. */
interface Kept {
  key: string;
  uses: AlgUse[];
  whole: boolean;
}
const KEY = `${USE_VERSION}|${STAGES_VERSION}`;

let kept = new Map<string, Kept>();
let loaded: Promise<void> | null = null;
let solves: SolveRecord[] = [];
let queue: SolveRecord[] = [];
let unsaved: [string, Kept][] = [];
let cases: ReadonlyMap<string, LearnedCase> = new Map();
let unplaced: ReadonlyMap<string, number> = new Map();
let ready = false;
/** What was last looked at: solves, and the algorithms they were compared with. */
let seen = "";
let steps: Generator<void, Map<string, LearnedCase>> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let started = false;
let watchers = 0;
let lastNotify = 0;
let snapshot: MyAlgsSnapshot | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  snapshot = null;
  lastNotify = Date.now();
  for (const l of [...listeners]) l();
}
export function onMyAlgs(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const myAlgsSnapshot = (): MyAlgsSnapshot => (snapshot ??= { ready, done: solves.length - queue.length, total: solves.length, cases, unplaced, choosing: choosing() });

// ─── the setting ───

export function choosing(): boolean {
  try {
    return (JSON.parse(localStorage.getItem(SETTING) ?? "{}") as { off?: boolean } | null)?.off !== true;
  } catch {
    return true;
  }
}
/** Off: the sets are as if the app had never chosen anything. */
export function setChoosing(on: boolean): void {
  if (on) localStorage.removeItem(SETTING);
  else localStorage.setItem(SETTING, JSON.stringify({ off: true }));
  if (on) choose();
  else for (const [group, subgroup] of SETS) saveAutoChoices(group, subgroup, null);
  notify();
}

// ─── the sets ───

const casesOf = (group: string, subgroup?: string): AlgorithmCase[] => (subgroup ? getSubgroupCases(group, subgroup) : loadAlgGroup(group));
/** The case as it is in its set now. */
export const caseInSet = (c: LearnedCase): AlgorithmCase | undefined => {
  const { group, subgroup } = setOf(c);
  return casesOf(group, subgroup).find((x) => x.name === c.name);
};

/** Without what the app added: the result must not depend on what it was before. */
function lookup(): (c: Pick<LearnedCase, "kind" | "name" | "slot" | "stuck">) => Listed[] {
  const sets = new Map<string, Map<string, Listed[]>>();
  return (c) => {
    const { group, subgroup } = setOf(c);
    const id = `${group}|${subgroup}`;
    let set = sets.get(id);
    if (!set) sets.set(id, (set = new Map(casesOf(group, subgroup).map((k) => [k.name, k.algList.filter((v) => !isAutoVariant(v.id)).map(({ id, alg }) => ({ id, alg }))]))));
    return set.get(c.name) ?? [];
  };
}

/** The variant of the set that is this way. */
export const variantOfWay = (caseName: string, way: Pick<Way, "alg" | "listed">): string => way.listed ?? autoVariantId(caseName, way.alg);
/** How often the solves show this variant of a case, if it is the one the user does. */
export function shownInSolves(group: string, subgroup: string | undefined, caseName: string, variantId: string | undefined): { uses: number; seen: number } | null {
  for (const slot of group === "f2l" ? ALL_SLOTS : [undefined]) {
    if (slot && SLOT_SUBGROUP[slot] !== subgroup) continue;
    const c = cases.get(group === "f2l" ? `f2l|${caseName}|${slot}` : group === "advanced-f2l" ? `af2l|${caseName}|${subgroup}` : `${group}|${caseName}`);
    if (c?.chosen && c.main && variantOfWay(caseName, c.main) === variantId) return { uses: c.main.uses, seen: c.seen };
  }
  return null;
}
const ALL_SLOTS = Object.keys(SLOT_SUBGROUP) as F2LSlot[];

function choose(): void {
  if (!ready || !choosing()) return;
  const bySet = new Map<string, Map<string, AutoChoice>>();
  for (const c of cases.values()) {
    const way = c.chosen;
    if (!way) continue;
    const { group, subgroup } = setOf(c);
    const id = `${group}|${subgroup ?? ""}`;
    if (!bySet.has(id)) bySet.set(id, new Map());
    bySet.get(id)!.set(c.name, { alg: way.alg, listed: way.listed, same: (alg) => keyOfAlg(alg, c.slot) === way.key });
  }
  for (const [group, subgroup] of SETS) {
    const choices = bySet.get(`${group}|${subgroup ?? ""}`);
    if (choices) saveAutoChoices(group, subgroup, choices);
  }
}

/** What was chosen by hand is given up for what the solves show. */
export function useWhatSolvesShow(c: LearnedCase): void {
  const { group, subgroup } = setOf(c);
  undoHandChoice(group, subgroup, c.name);
  choose();
  notify();
}

// ─── the database ───

let db: Promise<IDBDatabase | null> | null = null;
const openDb = (): Promise<IDBDatabase | null> =>
  (db ??= new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));
async function readKept(): Promise<Map<string, Kept>> {
  const d = await openDb();
  if (!d) return new Map();
  return new Promise((resolve) => {
    try {
      const store = d.transaction(STORE, "readonly").objectStore(STORE);
      const ids = store.getAllKeys();
      const values = store.getAll() as IDBRequest<Kept[]>;
      values.onsuccess = () => resolve(new Map(ids.result.map((id, i) => [String(id), values.result[i]] as const).filter(([, k]) => k?.key === KEY)));
      values.onerror = () => resolve(new Map());
    } catch {
      resolve(new Map());
    }
  });
}
function save(): void {
  const list = unsaved;
  if (!list.length) return;
  unsaved = [];
  void openDb().then((d) => {
    try {
      const store = d?.transaction(STORE, "readwrite").objectStore(STORE);
      for (const [id, k] of list) store?.put(k, id);
    } catch {
      // a cache: read again next time
    }
  });
}

// ─── reading ───

const load = (): Promise<void> =>
  (loaded ??= readKept().then((all) => {
    for (const [id, k] of kept) all.set(id, k);
    kept = all;
  }));

function read(record: SolveRecord): void {
  let uses: AlgUse[] = [];
  try {
    uses = usesOf(heldSolve(record), currentBoundaries(record));
  } catch {
    // a solve that cannot be made out says nothing
  }
  const k: Kept = { key: KEY, uses, whole: !record.hasOrientationTrack || !!trackOf(record.id) };
  kept.set(record.id, k);
  unsaved.push([record.id, k]);
}
/** The track of a solve from another computer can come after it. */
const isRead = (s: SolveRecord): boolean => {
  const k = kept.get(s.id);
  return !!k && (k.whole || !trackOf(s.id));
};

/** Is there anything new? Costs next to nothing. */
const state = () => `${solveRecords.size}|${recordDb.changedAt}|${algorithmsVersion()}`;
async function look(): Promise<void> {
  const now = state();
  if (now === seen) return;
  seen = now;
  await Promise.allSettled([load(), loadSolveTracks()]);
  solves = coachSolves().slice(0, READ_LIMIT);
  queue = solves.filter((s) => !isRead(s));
  steps = null;
  work = true;
}
/** Something is to be read or worked out. */
let work = false;

function* uses(): Generator<DatedUse> {
  for (const s of solves) for (const u of kept.get(s.id)?.uses ?? []) yield { ...u, at: s.endedAt, solve: s.id };
}

function slice(): void {
  const until = performance.now() + SLICE_MS;
  while (performance.now() < until) {
    const next = queue.shift();
    if (next) {
      if (!isRead(next)) read(next);
      continue;
    }
    steps ??= learnSteps(uses(), lookup());
    const s = steps.next();
    if (!s.done) continue;
    steps = null;
    work = false;
    save();
    cases = s.value;
    const lost = new Map<string, number>();
    for (const u of uses()) if (!caseIdOf(u)) lost.set(u.name, (lost.get(u.name) ?? 0) + 1);
    unplaced = lost;
    ready = true;
    const now = state();
    choose();
    // its own additions are no news
    if (seen === now) seen = state();
    return notify();
  }
  if (Date.now() - lastNotify > NOTIFY_MS && watchers) {
    save();
    notify();
  }
}

/** A page that shows them does not wait for the cube to have been still for a while. */
const free = () => (watchers ? !attemptRunning() : betweenAttempts(performance.now()));
async function turn(): Promise<void> {
  timer = undefined;
  if (free()) {
    try {
      await look();
      if (work && free()) slice();
    } catch (err) {
      // not again and again: with the next solve
      console.error("My algorithms", err);
      work = false;
    }
  }
  timer ??= setTimeout(() => void turn(), work && free() ? REST_MS : LOOK_MS);
  (timer as { unref?: () => void }).unref?.();
}
function soon(): void {
  clearTimeout(timer);
  timer = setTimeout(() => void turn(), 0);
}

/** From now on, as long as the page is open (main.tsx). */
export function startMyAlgs(): void {
  if (started) return;
  started = true;
  // the tracks read anew: what was read without them can be read now
  onSolveTracks(() => void (seen = ""));
  soon();
}
/** A page shows them: at once. Returns the end of it. */
export function openMyAlgs(): () => void {
  watchers++;
  startMyAlgs();
  soon();
  return () => void watchers--;
}

/** All of it, now: for scripts and tests. */
export async function readMyAlgs(): Promise<MyAlgsSnapshot> {
  seen = "";
  await look();
  while (work) slice();
  return myAlgsSnapshot();
}
