/**
 * Saves the practice data to the user's private repository on GitHub, and
 * brings in what was done on the other computers (docs/coach/16-data.md). The
 * work is done in a worker made for each round (githubSync/sync.worker); the
 * page only says when, and hands over the settings.
 *
 * WHEN. Some seconds after the page was opened; at the end of a session; when
 * the cube has been still for some minutes; when the page is hidden. Never
 * while a clock runs, and only if something has changed. What failed is tried
 * again later, less and less often, and at once when the browser is online.
 *
 * TWO TABS: a lock lets one of them save at a time.
 */

import { deviceName, folderName, repoOf } from "../logic/githubSync/files";
import { SESSIONS } from "../logic/backupKeys";
import { mergeSessions } from "../logic/backupMerge";
import type { StoredSession } from "../types/solve";
import { attemptGoingOn, attemptRunning, betweenAttempts, stillFor } from "./attemptState";
import { CHECKUP_KEY, mergedCheckups } from "./checkup";
import { refreshCoachData } from "./coachData";
import { addPastPlans, onCoachPlanChange } from "./coachPlan";
import { recordDb } from "./db";
import { settingsAsStored } from "./dbBackup";
import type { RecordName } from "./dbRecords";
import { type Link, RECORDS_IN_EVENT, isLinked, needsUser, readLink, tellLink, writeLink } from "./githubLink";
import type { SyncResult } from "./githubSync/run";
import type { FromWorker, ToWorker } from "./githubSync/sync.worker";
import { onSessionMoment, sessionMoment } from "./session";
import { getSessions } from "./solveStore";
import { resetSolveTracks } from "./solveTracks";
import { isQuiet } from "./voice";

const LOOK_MS = 15_000;
/** The cube still for so long: a pause. */
const PAUSE_MS = 3 * 60_000;
/** Back at the page after so long: look what the other computer did. */
const AWAY_MS = 10 * 60_000;
const AGAIN_MS = [60_000, 5 * 60_000, 15 * 60_000, 3600_000];
const LOCK = "nact_github";

type Answer = { ok: SyncResult | null } | { trouble: NonNullable<Link["trouble"]> };

let stopWorker: (() => void) | null = null;
/** The round that is running. */
let running: Promise<void> | null = null;
let last: SyncResult | null = null;
let changedAt = 0;
/** What had changed by then has been handed over. */
let startedAt = 0;
let lookedAt = 0;
let failures = 0;
let notBefore = 0;

export const isSaving = (): boolean => running !== null;
/** What the last round of this visit did. */
export const lastRound = (): SyncResult | null => last;

// ─── the worker ───

/** The session each of these is here; new ones are added. */
function takeSessions(list: unknown[]): Record<string, string> {
  const full = { inspectionMode: "wca", customInspectionSeconds: 15, inputMethod: "cube", startingStage: "scratch", solveMethod: "CFOP", moveCountOnly: false };
  const { sessions, map, added } = mergeSessions(getSessions(), list.map((s) => ({ ...full, ...(s as StoredSession) })));
  if (added) localStorage.setItem(SESSIONS, JSON.stringify(sessions));
  return Object.fromEntries(map);
}
function takeExtras(data: Record<string, unknown>): void {
  addPastPlans(data.nact_coach);
  const checked = mergedCheckups(data[CHECKUP_KEY]);
  if (checked) localStorage.setItem(CHECKUP_KEY, JSON.stringify(checked));
}
const free = () =>
  new Promise<void>((resolve) => {
    // a case to look at is an exercise too, though nothing turns; a page left alone for minutes is not
    const look = () => ((betweenAttempts(performance.now()) && !isQuiet()) || stillFor(performance.now()) >= PAUSE_MS ? resolve() : void setTimeout(look, 1000));
    look();
  });

/** One job in a worker of its own, which is gone afterwards. */
function inWorker(job: ToWorker, told: (store: RecordName, ids: string[]) => void = () => undefined): Promise<Answer> {
  return new Promise((resolve) => {
    const w = new Worker(new URL("./githubSync/sync.worker.ts", import.meta.url), { type: "module" });
    const end = (a: Answer) => {
      w.terminate();
      if (stopWorker === stop) stopWorker = null;
      resolve(a);
    };
    const stop = () => end({ trouble: "other" });
    stopWorker = stop;
    w.onerror = () => end({ trouble: "other" });
    w.onmessage = async ({ data }: MessageEvent<FromWorker>) => {
      if ("told" in data) return told(data.told, data.ids);
      if (!("ask" in data)) return end("ok" in data ? data : { trouble: data.trouble });
      const { id } = data;
      try {
        const value = data.ask === "sessions" ? takeSessions(data.value as unknown[]) : data.ask === "extras" ? takeExtras(data.value as Record<string, unknown>) : await free();
        w.postMessage({ answer: id, value } satisfies ToWorker);
      } catch {
        w.postMessage({ answer: id, failed: true } satisfies ToWorker);
      }
    };
    w.postMessage(job);
  });
}

// ─── a round ───

async function round(bring: boolean): Promise<void> {
  const link = readLink();
  if (!link?.token) return;
  startedAt = lookedAt = Date.now();
  // the database out of reach: what is seen here is not everything
  if (recordDb.mode !== "db" || !(await recordDb.settled())) return failed(link, "database");
  const learnt = new Map<RecordName, string[]>();
  const a = await inWorker({ do: "sync", repo: link.repo, token: link.token, input: { device: link.device, settings: settingsAsStored(), app: __BUILD_ID__, bring: bring && link.bring } }, (store, ids) =>
    learnt.set(store, [...(learnt.get(store) ?? []), ...ids])
  );
  if (learnt.size || ("ok" in a && a.ok?.tracksIn)) {
    // sending took a while: somebody may be solving again
    await free();
    await recordDb.learnt(learnt);
    if ("ok" in a && a.ok?.tracksIn) resetSolveTracks();
    refreshCoachData();
    window.dispatchEvent(new Event(RECORDS_IN_EVENT));
  }
  // disconnected, or connected to something else meanwhile
  const now = readLink();
  if (!now || now.token !== link.token || now.repo !== link.repo) return;
  if ("ok" in a && a.ok) {
    failures = notBefore = 0;
    last = a.ok;
    writeLink({ ...now, savedAt: a.ok.savedAt, trouble: null, since: null });
  } else if ("trouble" in a) failed(now, a.trouble);
}
function failed(link: Link, trouble: NonNullable<Link["trouble"]>): void {
  notBefore = needsUser(trouble) ? Infinity : Date.now() + AGAIN_MS[Math.min(failures++, AGAIN_MS.length - 1)];
  // asked again next time
  startedAt = 0;
  changedAt ||= 1;
  writeLink({ ...link, trouble, since: link.since ?? Date.now() });
}
/** `asked`: by the user, so it waits for another tab that is saving; otherwise that one does it. */
function save(bring: boolean, asked = false): Promise<void> {
  running ??= (async () => {
    try {
      if (navigator.locks) await navigator.locks.request(LOCK, { ifAvailable: !asked }, (lock) => (lock ? round(bring) : undefined));
      else await round(bring);
    } catch {
      // nothing was changed: the next one does it
    } finally {
      running = null;
      tellLink();
    }
  })();
  tellLink();
  return running;
}

/** The button in the settings. */
export async function saveNow(): Promise<void> {
  if (running) await running;
  notBefore = 0;
  await save(true, true);
}

/** Tests at once, and saves at once if it works. Null: connected. */
export async function connect(typed: string, token: string, bring: boolean): Promise<NonNullable<Link["trouble"]> | "name" | null> {
  const repo = repoOf(typed);
  if (!repo) return "name";
  const clean = token.trim();
  if (!clean) return "token";
  const a = await inWorker({ do: "check", repo, token: clean });
  if ("trouble" in a) return a.trouble;
  const before = readLink();
  const name = deviceName(navigator.userAgent);
  const device = before?.device ?? { id: folderName(name, crypto.randomUUID().slice(0, 4)), name };
  try {
    writeLink({ repo, token: clean, device, bring, savedAt: before?.repo === repo ? before.savedAt : null, trouble: null, since: null });
  } catch {
    return "database"; // the browser's storage is full
  }
  void saveNow();
  return null;
}
/** Forgets the token. What was saved stays on GitHub, and what is here stays here. */
export function disconnect(): void {
  const l = readLink();
  if (l) writeLink({ ...l, token: "", trouble: null, since: null });
  last = null;
  stopWorker?.();
}
export function setBring(bring: boolean): void {
  const l = readLink();
  if (!l) return;
  writeLink({ ...l, bring });
  if (bring) void save(true);
}

// ─── when ───

function look(): void {
  const [now, still] = [Date.now(), stillFor(performance.now())];
  if (running || !isLinked() || now < notBefore || attemptRunning()) return;
  const changed = Math.max(changedAt, recordDb.changedAt);
  if (changed <= startedAt) return;
  const over = sessionMoment()?.kind === "end" && betweenAttempts(performance.now());
  // someone without a smart cube: the last solve saved is the last sign of them
  if (over || (still >= PAUSE_MS && now - changed >= PAUSE_MS)) void save(true);
}

let started = false;
/** Once, when the page stands (main.tsx). */
export function startSaving(): void {
  if (started) return;
  started = true;
  // whatever happened before this page was opened
  if (isLinked() && !attemptGoingOn(performance.now())) void save(true);
  else changedAt = 1;
  onCoachPlanChange(() => (changedAt = Date.now()));
  onSessionMoment(() => sessionMoment()?.kind === "end" && setTimeout(look, 7000));
  setInterval(look, LOOK_MS);
  window.addEventListener("online", () => {
    if (notBefore !== Infinity) notBefore = 0;
    look();
  });
  document.addEventListener("visibilitychange", () => {
    if (running || !isLinked() || notBefore === Infinity || attemptRunning()) return;
    if (document.hidden) {
      // it may be closed next: only what is new here, without waiting for anything
      if (Math.max(changedAt, recordDb.changedAt) > startedAt) void save(false);
    } else if (Date.now() - lookedAt > AWAY_MS && Date.now() >= notBefore) void save(true);
  });
}
