/**
 * The app's one record database (services/dbRecords: how it works, what
 * happens to the old localStorage copy, two tabs, a full disk).
 *
 * `storageReady()` is awaited once, before the first render (main.tsx). From
 * then on services/solveStore and services/trainerStore answer from memory.
 */

import { ATTEMPT_KIND, SOLVE_KIND } from "./dbKinds";
import { RecordDb } from "./dbRecords";
import { INSIGHTS_KEY, clearStoredFacts } from "./insightStore";

export const recordDb = new RecordDb({
  // The insight cache rebuilds itself: it makes way for the history. Its writes stop even if the key is not there yet.
  makeRoom() {
    const had = localStorage.getItem(INSIGHTS_KEY) !== null;
    clearStoredFacts();
    return had;
  },
  onAdded: () => void askToPersist(),
});
export const solveRecords = recordDb.store(SOLVE_KIND);
export const attemptRecords = recordDb.store(ATTEMPT_KIND);

/** Resolves once the history is in memory. Never rejects: without IndexedDB, localStorage is used as before. */
export const storageReady = (): Promise<void> => recordDb.ready();

// ─── persistent storage ───

const ASKED_KEY = "nact_persist_asked";
const WORTH_KEEPING = 10;
const ASK_AGAIN_MS = 30 * 24 * 3600_000;
let askedNow = false;

/**
 * Ask the browser not to clear this site's data when the disk gets full. After
 * a record was saved, once there is a history worth it. Chrome decides without
 * a question; Firefox shows one, so at most once in 30 days.
 */
async function askToPersist(): Promise<void> {
  if (askedNow || typeof navigator === "undefined" || !navigator.storage?.persist) return;
  if (solveRecords.size + attemptRecords.size < WORTH_KEEPING) return;
  askedNow = true;
  try {
    if (await navigator.storage.persisted()) return;
    if (Date.now() - Number(localStorage.getItem(ASKED_KEY) ?? 0) < ASK_AGAIN_MS) return;
    localStorage.setItem(ASKED_KEY, String(Date.now()));
    await navigator.storage.persist();
  } catch {
    // not supported / no room for the note: the data is stored all the same
  }
}
