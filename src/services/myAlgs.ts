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
 * WHAT THEY COST (logic/myAlgs/costs) comes after it: every solve is read once
 * more for how long each algorithm took and what went wrong (15 ms), kept the
 * same way, and read again when the algorithms of its OLL or PLL are others.
 * Putting them together takes a second: in a worker, only while a page shows
 * it, and called off when a clock begins to run.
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
import { executionsOf } from "../logic/algReport/read";
import type { Execution } from "../logic/algReport/types";
import { type AlgCost, costId, costsOf } from "../logic/myAlgs/costs";
import { type AlgUse, USE_VERSION, usesOf } from "../logic/myAlgs/read";
import type { Listed } from "../logic/myAlgs/writing";
import type { AlgorithmCase } from "../types/algorithm";
import type { SolveRecord } from "../types/solve";
import type { CostsAnswer, CostsAsked } from "./algCosts.worker";
import { chooseByHand, getSubgroupCases, saveAutoChoices, undoHandChoice } from "./algGroupRegistry";
import { type AutoChoice, algorithmsVersion, autoVariantId, isAutoVariant } from "./algOverlayStore";
import { loadAlgGroup } from "./algorithmStore";
import { attemptRunning, betweenAttempts, onAttemptStart } from "./attemptState";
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
/** What was read is kept this often: a page closed in between does not begin again. */
const SAVE_MS = 3000;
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
  /** By case (costs.ts `costId`), the most costly first; null: not worked out yet. */
  costs: ReadonlyMap<string, AlgCost> | null;
  /** Solves read for them. */
  costsDone: number;
}

/** `whole`: with the track of a solve that has one. */
interface Kept {
  key: string;
  uses: AlgUse[];
  whole: boolean;
  /** Its executions (logic/algReport), as JSON: only the worker needs them. Absent: not read yet. */
  runs?: string;
  /** Its OLL and PLL, and what algorithms those had when it was read. */
  last?: [kind: "oll" | "pll", name: string][];
  algs?: string;
}
const KEY = `${USE_VERSION}|${STAGES_VERSION}`;
/** Goes up when logic/algReport or logic/myAlgs/costs says something else about the same solves: what was kept of them is read again. */
const COST_VERSION = 1;
/** Where the costs lie, beside the solves. */
const COSTS_ID = "\u0000costs";
interface KeptCosts {
  key: string;
  of: string;
  list: AlgCost[];
}
const COSTS_KEY = `costs|${COST_VERSION}`;

let kept = new Map<string, Kept>();
let loaded: Promise<void> | null = null;
let solves: SolveRecord[] = [];
let queue: SolveRecord[] = [];
/** Solves whose executions are to be read. */
let runQueue: SolveRecord[] = [];
let unsaved = new Map<string, Kept | KeptCosts>();
let costs: ReadonlyMap<string, AlgCost> | null = null;
/** The solves and algorithms `costs` are of, and those they should be of. */
let costsOfNow = "";
let costsWanted = "";
let stopCounting: (() => void) | null = null;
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
export const myAlgsSnapshot = (): MyAlgsSnapshot => (snapshot ??= { ready, done: solves.length - queue.length, total: solves.length, cases, unplaced, choosing: choosing(), costs, costsDone: ready ? solves.length - runQueue.length : 0 });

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
  // (no solves at all: then it is more likely that they could not be read)
  if (!ready || !choosing() || !cases.size) return;
  const bySet = new Map<string, Map<string, AutoChoice>>();
  for (const c of cases.values()) {
    const way = c.chosen;
    if (!way) continue;
    const { group, subgroup } = setOf(c);
    const id = `${group}|${subgroup ?? ""}`;
    if (!bySet.has(id)) bySet.set(id, new Map());
    bySet.get(id)!.set(c.name, { alg: way.alg, listed: way.listed });
  }
  for (const [group, subgroup] of SETS) saveAutoChoices(group, subgroup, bySet.get(`${group}|${subgroup ?? ""}`) ?? new Map());
}

/** What was chosen by hand is given up for what the solves show. With the switch off nothing would follow them: then that one is the choice by hand. */
export function useWhatSolvesShow(c: LearnedCase): void {
  const { group, subgroup } = setOf(c);
  if (choosing()) {
    undoHandChoice(group, subgroup, c.name);
    choose();
  } else if (c.chosen) chooseByHand(group, subgroup, c.name, { alg: c.chosen.alg, listed: c.chosen.listed });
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
async function readKept(): Promise<Map<string, Kept | KeptCosts>> {
  const d = await openDb();
  if (!d) return new Map();
  return new Promise((resolve) => {
    try {
      const store = d.transaction(STORE, "readonly").objectStore(STORE);
      const ids = store.getAllKeys();
      const values = store.getAll() as IDBRequest<(Kept | KeptCosts)[]>;
      values.onsuccess = () => resolve(new Map(ids.result.map((id, i) => [String(id), values.result[i]] as const).filter(([, k]) => k?.key === KEY || k?.key === COSTS_KEY)));
      values.onerror = () => resolve(new Map());
    } catch {
      resolve(new Map());
    }
  });
}
let lastSave = 0;
function save(): void {
  lastSave = Date.now();
  const list = unsaved;
  if (!list.size) return;
  unsaved = new Map();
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
    const known = all.get(COSTS_ID) as KeptCosts | undefined;
    all.delete(COSTS_ID);
    for (const [id, k] of kept) all.set(id, k);
    kept = all as Map<string, Kept>;
    if (known && !costs) {
      costs = new Map(known.list.map((c) => [costId(c), c]));
      costsOfNow = known.of;
    }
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
  unsaved.set(record.id, k);
}

/** What algorithms these cases have, by the texts; the same until one is added or changed. */
function algsOf(last: NonNullable<Kept["last"]>): string {
  if (textsOf !== algorithmsVersion()) texts.clear();
  textsOf = algorithmsVersion();
  if (!texts.size) for (const kind of ["oll", "pll"] as const) for (const c of loadAlgGroup(kind)) texts.set(`${kind}|${c.name}`, hash(c.algList.map((v) => v.alg).join("|")));
  return last.map(([kind, name]) => texts.get(`${kind}|${name}`)).join("|");
}
const texts = new Map<string, string>();
let textsOf = -1;
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
const runsKey = (last: NonNullable<Kept["last"]>) => `${COST_VERSION}|${algsOf(last)}`;
const hasRuns = (s: SolveRecord): boolean => {
  const k = kept.get(s.id);
  return k?.runs !== undefined && k.algs === runsKey(k.last ?? []);
};
function readRuns(record: SolveRecord): void {
  const k = kept.get(record.id);
  if (!k) return;
  let runs: Execution[] = [];
  try {
    runs = executionsOf(heldSolve(record), currentBoundaries(record));
  } catch {
    // as above
  }
  const last = runs.flatMap((x): NonNullable<Kept["last"]> => (x.kind === "f2l" ? [] : [[x.kind, x.name]]));
  const now: Kept = { ...k, runs: JSON.stringify(runs), last, algs: runsKey(last) };
  kept.set(record.id, now);
  unsaved.set(record.id, now);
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
  runQueue = [];
  steps = null;
  learnt = false;
  work = true;
}
/** Something is to be read or worked out. */
let work = false;
/** `cases` are of these solves. */
let learnt = false;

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
    if (learnt) {
      const record = runQueue.shift();
      if (record) {
        readRuns(record);
        continue;
      }
      work = false;
      costsWanted = hash([COST_VERSION, ...solves.map((s) => s.id + kept.get(s.id)?.algs)].join(","));
      save();
      return notify();
    }
    steps ??= learnSteps(uses(), lookup());
    const s = steps.next();
    if (!s.done) continue;
    steps = null;
    learnt = true;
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
    runQueue = solves.filter((s) => !hasRuns(s));
    return notify();
  }
  if (Date.now() - lastSave > SAVE_MS) save();
  if (Date.now() - lastNotify > NOTIFY_MS && watchers) notify();
}

// ─── what they cost ───

function setCosts(list: AlgCost[], of: string): void {
  costs = new Map(list.map((c) => [costId(c), c]));
  costsOfNow = of;
  unsaved.set(COSTS_ID, { key: COSTS_KEY, of, list });
  save();
  notify();
}
const runsNow = () => solves.flatMap((s) => kept.get(s.id)?.runs ?? []);
function countCosts(): void {
  const of = costsWanted;
  const sets = Object.fromEntries(["alg_group_oll", "alg_group_pll"].flatMap((k) => ((v) => (v === null ? [] : [[k, v]]))(localStorage.getItem(k))));
  const worker = new Worker(new URL("./algCosts.worker.ts", import.meta.url), { type: "module" });
  const stop = (stopCounting = () => {
    worker.terminate();
    if (stopCounting === stop) stopCounting = null;
  });
  const failed = (why: unknown) => {
    stop();
    // not again and again: with the next solve
    costsOfNow = of;
    console.error("The costs of my algorithms", why);
  };
  worker.onerror = (e) => failed(e.message);
  worker.onmessage = (e: MessageEvent<CostsAnswer>) => {
    if ("error" in e.data) return failed(e.data.error);
    stop();
    setCosts(e.data.costs, of);
  };
  worker.postMessage({ runs: runsNow(), sets } satisfies CostsAsked);
}

/** A page that shows them does not wait for the cube to have been still for a while. */
const free = () => (watchers ? !attemptRunning() : betweenAttempts(performance.now()));
async function turn(): Promise<void> {
  timer = undefined;
  if (free()) {
    try {
      await look();
      if (work && free()) slice();
      if (!work && ready && watchers && costsWanted !== costsOfNow && !stopCounting && free()) countCosts();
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
  onAttemptStart(() => stopCounting?.());
  soon();
}
/** A page shows them: at once. Returns the end of it. */
export function openMyAlgs(): () => void {
  watchers++;
  startMyAlgs();
  soon();
  return () => void watchers--;
}

/** All of it, now: for scripts and tests. `withCosts`: takes a second or more. */
export async function readMyAlgs({ withCosts = false } = {}): Promise<MyAlgsSnapshot> {
  seen = "";
  await look();
  while (work && (withCosts || !learnt)) slice();
  if (withCosts) setCosts(costsOf(runsNow().flatMap((r) => JSON.parse(r) as Execution[])), costsWanted);
  return myAlgsSnapshot();
}
