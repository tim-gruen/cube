/**
 * The databases as the copy to GitHub sees them, from a worker: the same
 * records the pages use (services/dbRecords), touched as another tab would.
 * Every tab hears which records changed and reads those again.
 */

import { isAttemptRecord, isSolveRecord } from "../../logic/backupMerge";
import { type Deletion, dayFile, isSound } from "../../logic/githubSync/files";
import { ATTEMPT_KIND, SOLVE_KIND } from "../dbKinds";
import { DB_NAME, DB_VERSION, DELETED, type Gone, META, NAMES, type Raw, type RecordName, type Row, tombstone } from "../dbRecords";

const KIND = { solves: SOLVE_KIND, attempts: ATTEMPT_KIND };
const VALID = { solves: isSolveRecord, attempts: isAttemptRecord };
const TRACKS_DB = "nact_orientation";
const TRACKS = "tracks";
const OWN_DB = "nact_github_sync";
const OWN = "kv";
const FIRST_DATE = 1e12;
const HISTORY = "github_history";

const request = <R>(r: IDBRequest<R>): Promise<R> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
const over = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("aborted"));
  });

function open(idb: IDBFactory, name: string, version: number, store: string | null): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = idb.open(name, version);
    req.onupgradeneeded = () => {
      // the records' database is made by the page alone: an empty one of ours would look like a lost history
      if (store === null) req.transaction!.abort();
      else req.result.createObjectStore(store);
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
  });
}

/** What was already read from a file, or written to it. */
export interface Known {
  sha: string;
  /** Records in it. */
  n: number;
}

export class SyncStore {
  private constructor(
    private readonly records: IDBDatabase,
    private readonly held: IDBDatabase,
    private readonly own: IDBDatabase
  ) {}

  static async open(idb: IDBFactory): Promise<SyncStore> {
    return new SyncStore(await open(idb, DB_NAME, DB_VERSION, null), await open(idb, TRACKS_DB, 1, TRACKS), await open(idb, OWN_DB, 1, OWN));
  }
  close(): void {
    for (const db of [this.records, this.held, this.own]) db.close();
  }

  // ─── notes ───

  async note<T>(key: string): Promise<T | undefined> {
    return request(this.own.transaction(OWN).objectStore(OWN).get(key) as IDBRequest<T | undefined>);
  }
  async setNote(key: string, value: unknown): Promise<void> {
    const tx = this.own.transaction(OWN, "readwrite");
    tx.objectStore(OWN).put(value, key);
    await over(tx);
  }

  // ─── the records ───

  /** A name for this very database: another one than last time means the browser lost the history, and what was read into it is not there. */
  async history(): Promise<string> {
    const tx = this.records.transaction(META, "readwrite");
    const done = over(tx);
    const meta = tx.objectStore(META);
    let name = await request(meta.get(HISTORY) as IDBRequest<string | undefined>);
    if (!name) meta.put((name = crypto.randomUUID()), HISTORY);
    await done;
    return name;
  }

  /** All of it, as of one moment. */
  async all(): Promise<{ rows: Record<RecordName, Row[]>; deletions: Deletion[] }> {
    const tx = this.records.transaction([...NAMES, DELETED]);
    const gone = tx.objectStore(DELETED);
    const [solves, attempts, keys, values] = await Promise.all([
      request(tx.objectStore("solves").getAll() as IDBRequest<Row[]>),
      request(tx.objectStore("attempts").getAll() as IDBRequest<Row[]>),
      request(gone.getAllKeys()),
      request(gone.getAll() as IDBRequest<(number | Gone)[]>),
    ]);
    const deletions = keys.flatMap((k, i): Deletion[] => {
      const [store, id] = [String(k).split(":")[0], String(k).slice(String(k).indexOf(":") + 1)];
      const v = values[i];
      return store === "solves" || store === "attempts" ? [{ store, id, ...(typeof v === "number" ? { at: v } : { ...v, at: Number(v?.at) || 0 }) }] : [];
    });
    return { rows: { solves, attempts }, deletions };
  }

  /** Those of `raws` that would be new here. */
  async unknown(store: RecordName, raws: readonly unknown[]): Promise<Raw[]> {
    const tx = this.records.transaction([store, DELETED]);
    const [here, gone] = await Promise.all([request(tx.objectStore(store).getAllKeys()), request(tx.objectStore(DELETED).getAllKeys())]);
    const [has, was] = [new Set<unknown>(here), new Set<unknown>(gone)];
    return (raws.filter((r) => VALID[store](r) && isSound(r as Raw, store)) as Raw[]).filter((r) => !has.has(r.id) && !was.has(tombstone(store, r.id as string)));
  }

  /** Adds what is neither here nor deleted here. `from`: the computer it is from; null: this one. Returns the ids added. */
  async add(store: RecordName, raws: readonly Raw[], from: string | null, now: number): Promise<string[]> {
    if (!raws.length) return [];
    const tx = this.records.transaction([store, DELETED], "readwrite");
    const done = over(tx);
    const s = tx.objectStore(store);
    const d = tx.objectStore(DELETED);
    const added: string[] = [];
    try {
      // records without a date: after the others without one, before all that have one
      const undated = raws.some((r) => !dated(r)) ? (await request(s.getAll() as IDBRequest<Row[]>)).reduce((m, r) => (r.seq < FIRST_DATE ? Math.max(m, r.seq) : m), 0) : 0;
      let k = 0;
      for (const r of raws) {
        const id = r.id as string;
        const seq = dated(r) ? (r.endedAt as number) : undated + ++k;
        const [here, gone] = await Promise.all([request(s.getKey(id)), request(d.getKey(tombstone(store, id)))]);
        if (here !== undefined || gone !== undefined) continue;
        s.put({ id, seq, at: now, json: JSON.stringify(KIND[store].encode(r)), ...(from !== null && { from }) } satisfies Row);
        added.push(id);
      }
    } catch (err) {
      done.catch(() => undefined);
      try {
        tx.abort();
      } catch {
        // over already
      }
      throw err;
    }
    await done;
    return added;
  }

  /**
   * What was deleted on another computer goes here too, unless the user brought
   * it in from a file after that. What that computer has back since comes
   * back. What it only cleared for itself (`here`) is kept by this one from now
   * on: nobody else has it any more. Returns the ids deleted here.
   */
  async deleteAs(from: string, list: readonly Deletion[]): Promise<{ store: RecordName; id: string }[]> {
    const theirs = list.filter((x) => !x.here);
    const now = new Set(theirs.map((x) => tombstone(x.store, x.id)));
    const tx = this.records.transaction([...NAMES, DELETED], "readwrite");
    const done = over(tx);
    const d = tx.objectStore(DELETED);
    const out: { store: RecordName; id: string }[] = [];
    try {
      const [keys, values] = await Promise.all([request(d.getAllKeys()), request(d.getAll() as IDBRequest<(number | Gone)[]>)]);
      keys.forEach((k, i) => {
        const v = values[i];
        if (typeof v === "object" && v.from === from && !now.has(String(k))) d.delete(k);
      });
      for (const { store, id } of list.filter((x) => x.here)) {
        const s = tx.objectStore(store);
        const row = await request(s.get(id) as IDBRequest<Row | undefined>);
        if (row?.from === from && !row.mine) s.put({ ...row, mine: true } satisfies Row);
      }
      const have = new Set(keys.map(String));
      for (const { store, id, at } of theirs) {
        if (have.has(tombstone(store, id))) continue;
        const s = tx.objectStore(store);
        const row = await request(s.get(id) as IDBRequest<Row | undefined>);
        if (row?.kept && row.kept >= at) continue;
        if (row) {
          s.delete(id);
          out.push({ store, id });
        }
        d.put({ at, from } satisfies Gone, tombstone(store, id));
      }
    } catch (err) {
      done.catch(() => undefined);
      try {
        tx.abort();
      } catch {
        // over already
      }
      throw err;
    }
    await done;
    return out;
  }

  /** Deletions of this computer that its browser has lost: noted again, but nothing that is here goes. */
  async addDeletions(list: readonly Deletion[]): Promise<void> {
    const tx = this.records.transaction([...NAMES, DELETED], "readwrite");
    const done = over(tx);
    const d = tx.objectStore(DELETED);
    for (const { store, id, at, here } of list) {
      const key = tombstone(store, id);
      const [row, gone] = await Promise.all([request(tx.objectStore(store).getKey(id)), request(d.getKey(key))]);
      if (row === undefined && gone === undefined) d.put({ at, ...(here && { here }) } satisfies Gone, key);
    }
    await done;
  }

  /** `days`: what a computer's folder now holds of some days (dayFile). What came from there and is there no more, this computer keeps from now on. */
  async keepMissing(store: RecordName, from: string, days: ReadonlyMap<string, ReadonlySet<string>>): Promise<void> {
    const tx = this.records.transaction(store, "readwrite");
    const done = over(tx);
    const s = tx.objectStore(store);
    for (const row of await request(s.getAll() as IDBRequest<Row[]>)) {
      if (row.from !== from || row.mine) continue;
      let there: ReadonlySet<string> | undefined;
      try {
        there = days.get(dayFile((JSON.parse(row.json) as Raw).endedAt));
      } catch {
        continue; // it can't be shown here either
      }
      if (there && !there.has(row.id)) s.put({ ...row, mine: true } satisfies Row);
    }
    await done;
  }

  // ─── how the cube was held ───

  async tracks(): Promise<Record<string, string>> {
    const s = this.held.transaction(TRACKS).objectStore(TRACKS);
    const [keys, values] = await Promise.all([request(s.getAllKeys()), request(s.getAll() as IDBRequest<unknown[]>)]);
    return Object.fromEntries(keys.flatMap((k, i) => (typeof values[i] === "string" ? [[String(k), values[i] as string]] : [])));
  }
  /** Of solves that are here; one that has its own keeps it. */
  async addTracks(list: readonly Record<string, unknown>[]): Promise<number> {
    const good = list.filter((t): t is { id: string; track: string } => typeof t.id === "string" && typeof t.track === "string");
    if (!good.length) return 0;
    const here = new Set<unknown>(await request(this.records.transaction("solves").objectStore("solves").getAllKeys()));
    const tx = this.held.transaction(TRACKS, "readwrite");
    const done = over(tx);
    const s = tx.objectStore(TRACKS);
    const have = new Set<unknown>(await request(s.getAllKeys()));
    const add = good.filter((t) => here.has(t.id) && !have.has(t.id));
    for (const t of add) s.put(t.track, t.id);
    await done;
    return add.length;
  }
  async dropTracks(ids: readonly string[]): Promise<void> {
    if (!ids.length) return;
    const tx = this.held.transaction(TRACKS, "readwrite");
    for (const id of ids) tx.objectStore(TRACKS).delete(id);
    await over(tx);
  }
}
const dated = (r: Raw) => typeof r.endedAt === "number" && r.endedAt >= FIRST_DATE;
