/**
 * Solves' orientation tracks (logic/orientationTrack: the gyro's calibrated
 * orientation through a solve, recorded when counting rotations is on) —
 * kept in IndexedDB, keyed by solve id, NOT in the solves' localStorage
 * blob (nact_solves is near its quota; a track is a few KB a solve).
 *
 * - The solve record carries `hasOrientationTrack: true`; the track is the
 *   base64 string encodeTrack made (version byte first).
 * - Deleting solves deletes their tracks (solveStore — also the oldest
 *   ones its quota fallback drops); "Clear all solve history" clears them;
 *   an import prunes the tracks of solves the imported history lacks.
 * - Backups (Settings → Export / Import) carry them under BACKUP_KEY as
 *   { [solveId]: track } — an older build ignores the key, an older backup
 *   has none.
 *
 * Everything is asynchronous and best-effort: without IndexedDB (tests, a
 * private window that refuses it) nothing is kept and nothing throws.
 */

const DB_NAME = "nact_orientation";
const STORE = "tracks";
/** The backup's key for the tracks. */
export const ORIENTATION_BACKUP_KEY = "nact_orientation_tracks";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> | null {
  if (typeof indexedDB === "undefined") return null;
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => (dbPromise = null));
  }
  return dbPromise;
}

/** One transaction on the store; resolves with `run`'s request result (or undefined) once it commits. */
async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const open = openDb();
  if (!open) return undefined;
  try {
    const db = await open;
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (err) {
    console.warn("orientation tracks:", err);
    return undefined;
  }
}

export function saveOrientationTrack(solveId: string, track: string): Promise<void> {
  return withStore("readwrite", (s) => void s.put(track, solveId)).then(() => undefined);
}

export async function getOrientationTrack(solveId: string): Promise<string | null> {
  const v = await withStore<unknown>("readonly", (s) => s.get(solveId));
  return typeof v === "string" ? v : null;
}

export function deleteOrientationTracks(solveIds: readonly string[]): Promise<void> {
  if (solveIds.length === 0) return Promise.resolve();
  return withStore("readwrite", (s) => solveIds.forEach((id) => s.delete(id))).then(() => undefined);
}

export function clearOrientationTracks(): Promise<void> {
  return withStore("readwrite", (s) => void s.clear()).then(() => undefined);
}

/** Every track: { [solveId]: track }. */
export async function allOrientationTracks(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const [keys, values] = await Promise.all([
    withStore<IDBValidKey[]>("readonly", (s) => s.getAllKeys()),
    withStore<unknown[]>("readonly", (s) => s.getAll()),
  ]);
  if (!keys || !values || keys.length !== values.length) return out;
  keys.forEach((k, i) => {
    if (typeof k === "string" && typeof values[i] === "string") out[k] = values[i] as string;
  });
  return out;
}

/** Tracks from a backup (BACKUP_KEY's value); anything not a { id: string } entry is skipped. */
export function importOrientationTracks(data: unknown): Promise<void> {
  if (!data || typeof data !== "object") return Promise.resolve();
  const entries = Object.entries(data as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string");
  if (entries.length === 0) return Promise.resolve();
  return withStore("readwrite", (s) => entries.forEach(([id, track]) => s.put(track, id))).then(() => undefined);
}

/** Drop the tracks of solves no longer kept (`keep`: the solve ids there are). */
export async function pruneOrientationTracks(keep: ReadonlySet<string>): Promise<void> {
  const keys = await withStore<IDBValidKey[]>("readonly", (s) => s.getAllKeys());
  const gone = (keys ?? []).filter((k): k is string => typeof k === "string" && !keep.has(k));
  await deleteOrientationTracks(gone);
}
