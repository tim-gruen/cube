/**
 * The long history (solves, trainer attempts) in IndexedDB, behind a mirror in
 * memory: reads are synchronous and cost nothing, writes are one record each.
 *
 * Why: localStorage holds about 5 M characters for the whole site, and every
 * change rewrote the whole history. Full meant old solves were dropped.
 *
 * ── A write ──
 * 1. The mirror changes at once (the caller goes on).
 * 2. The change is written to a tiny JOURNAL in localStorage, synchronously:
 *    one key per change (`nact_journal_…`), so tabs never rewrite each other's.
 *    IndexedDB may not finish before a tab closes; the journal has.
 * 3. A transaction applies it to IndexedDB; only once that has committed is
 *    the journal key removed. The next start applies whatever is left over.
 * Applying a change twice is harmless: an added record that exists already, or
 * was deleted since, is skipped; an old edit never replaces a newer one.
 *
 * ── Two tabs ──
 * Every change is applied to the record as it is in the database, inside the
 * transaction, never written from a tab's memory. Tabs tell each other which
 * ids changed (BroadcastChannel) and read those again.
 *
 * ── Deleting ──
 * leaves a tombstone (the id). The old localStorage copy, a journal left over
 * or another tab can then not bring the record back. Only an import or a merge
 * the user asks for lifts it.
 *
 * ── From localStorage (`legacyKey`), and an older build used afterwards ──
 * At start, if the old key's content is not what was last taken over (length
 * and hash are kept in `meta`): every record in it whose id is neither here nor
 * deleted here is added, all in one transaction; then everything is read back
 * and compared, and only then is the hash noted. Interrupted anywhere, the next
 * start does it again and skips what is there. The old copy is NOT touched.
 * So solves an older build adds later are merged in by id. What an older build
 * deletes or edits is not taken over: it also dropped old solves by itself when
 * storage was full, and that can't be told from a deletion.
 * A LATER RELEASE may remove the old copy at the end of `load()` (see there).
 *
 * ── Without IndexedDB ("local" mode; also before `ready()`, and in tests) ──
 * The old key is read and written as before, but nothing is dropped when it is
 * full: what does not fit stays in memory, is tried again with the next change,
 * and the user is told. If the history was already moved, or a copy of it begun
 * (MOVED_FLAG), and the database just can't be used today, new records go to the
 * old key and are merged by the next start that can open it; deletions and edits
 * are kept in the journal for it, else the copy would undo them.
 *
 * ── Other computers ──
 * services/githubSync writes to the same database from a worker, as one more
 * tab: rows with `from`, tombstones with `from` (what another computer has
 * deleted) and what only this browser should know (`here`).
 *
 * No React, no app types: services/solveStore and services/trainerStore say
 * what a record looks like, services/db.ts starts it.
 */

export const DB_NAME = "nact_records";
export const DB_VERSION = 1;
export const DELETED = "deleted";
export const META = "meta";
const JOURNAL_PREFIX = "nact_journal_";
/** localStorage: "1", the history was moved to IndexedDB in this browser; "0", a copy was begun, so the database may hold records. */
export const MOVED_FLAG = "nact_records_moved";
const START_TIMEOUT_MS = 10_000;
const RETRY_MS = 30_000;
/** A write that takes longer is reported (it may still succeed: then the notice goes). */
const SLOW_WRITE_MS = 10_000;
/** Edits of more records than this at once (the stage heal, recomputable) are not journaled, and are written in steps. */
const BULK = 50;
/** Between two records of the same time; a double still resolves it at today's dates. */
const STEP = 0.001;
/** Earlier than this is not a date (see solveStore solveEndedAt). */
const FIRST_DATE = 1e12;

export type RecordName = "solves" | "attempts";
export const NAMES: readonly RecordName[] = ["solves", "attempts"];
export type Raw = Record<string, unknown>;

export interface RecordKind<T extends { id: string }> {
  name: RecordName;
  /** The localStorage key it was kept under (an array of records). */
  legacyKey: string;
  /** A record (full, or as any build ever stored it) in its compact form. */
  encode(record: Raw): Raw;
  /** The full record from the compact form. */
  decode(stored: Raw): T;
  /** The shape older builds can read, from the compact form (backups, the old key). */
  portable(stored: Raw): Raw;
  /** Can this be loaded at all? */
  valid(raw: unknown): boolean;
}

/** A row of the database. `json` is the compact record: one string reads far quicker than thousands of small objects. */
export interface Row {
  id: string;
  /** The order: the time it ended, or just after the one before. */
  seq: number;
  /** When it was last edited. */
  at: number;
  json: string;
  /** The computer it was brought in from (its folder on GitHub): that one keeps it there, not this one. */
  from?: string;
  /** …but it was edited here since (OWN_EDIT): this computer keeps it as well. */
  mine?: true;
  /** When the user brought it in from a file: another computer's older deletion does not take it away again. */
  kept?: number;
}
/** The value of a tombstone: when it was deleted (a plain number too). */
export interface Gone {
  at: number;
  /** Replaced by a restored backup, or everything cleared: that is about this browser alone. */
  here?: true;
  /** Another computer has deleted it (its folder). */
  from?: string;
}
/** An edit of the user's own, not something worked out again. */
const OWN_EDIT = ["excluded", "sessionId"];
interface Entry<T> {
  id: string;
  seq: number;
  /** Dropped once decoded. */
  json: string | null;
  /** undefined: not decoded yet; null: can't be read (left alone in the database). */
  full: T | null | undefined;
  /** Row.from */
  from?: string;
}

interface Patch {
  id: string;
  set: Raw;
  unset?: string[];
}
type Change = { store: RecordName } & (
  | { op: "add"; id: string; seq: number; json: string }
  | { op: "patch"; items: Patch[] }
  /** `here`: the whole history cleared: that is about this browser alone (Gone.here). */
  | { op: "del"; ids: string[]; here?: true }
  /** Lifts the tombstones: imported while the database could not be used. Only ever in the journal. */
  | { op: "undel"; ids: string[] }
);
type Op = Change & {
  t: number;
  /** Its journal key; null: not journaled. */
  key: string | null;
  /** Left over from an earlier visit, or another tab's. */
  replay?: true;
};

interface Meta {
  /** Length and hash of the old key's content last taken over. */
  print: string;
  at: number;
  /** Records in it that could not be read, kept as they were. */
  damaged: unknown[];
}

export interface StorageProblem {
  /** write: something is not saved. unavailable: the moved history can't be opened. damaged: old records could not be read. lost: the browser removed the database. */
  kind: "write" | "unavailable" | "damaged" | "lost";
  text: string;
}

// ─── small helpers ───

const request = <R>(r: IDBRequest<R>): Promise<R> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
const committed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new DOMException("transaction aborted", "AbortError"));
  });
export const tombstone = (store: RecordName, id: string) => `${store}:${id}`;

export const isQuotaError = (err: unknown): boolean => err instanceof DOMException && (err.name === "QuotaExceededError" || err.code === 22);

const dateOf = (raw: Raw): number | null => (typeof raw.endedAt === "number" && raw.endedAt >= FIRST_DATE ? raw.endedAt : null);

/** Sort keys that keep the order the records come in. */
export function sequence(raws: readonly Raw[]): number[] {
  let prev = 0;
  return raws.map((r) => (prev = Math.max(dateOf(r) ?? 0, prev + (prev < FIRST_DATE ? 1 : STEP))));
}

/** Length and FNV-1a hash: did the old key change? */
function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `${s.length}:${(h >>> 0).toString(36)}`;
}

/** Callers share the mirror's records: an accidental write must fail, not change them. */
function deepFreeze<X>(v: X): X {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k in v) {
      const x = v[k];
      if (x && typeof x === "object") deepFreeze(x);
    }
  }
  return v;
}

function applyPatch(stored: Raw, p: Patch): Raw {
  const next: Raw = { ...stored, ...p.set, id: p.id };
  for (const k of p.unset ?? []) delete next[k];
  return next;
}

/** null: not readable. */
function parseArray(raw: string | null): unknown[] | null {
  if (raw === null) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

const idOf = (r: unknown): unknown => (r as Raw | null)?.id;

/** Local mode: changes applied to the old key's array. */
function applyToArray(list: unknown[], ops: readonly Op[], kind: RecordKind<{ id: string }>): unknown[] {
  for (const op of ops) {
    if (op.op === "add") {
      if (!list.some((r) => idOf(r) === op.id)) list = [...list, kind.portable(JSON.parse(op.json) as Raw)];
    } else if (op.op === "patch") {
      const by = new Map<unknown, Patch>(op.items.map((p) => [p.id, p]));
      list = list.map((r) => {
        const p = kind.valid(r) ? by.get(idOf(r)) : undefined;
        return p ? kind.portable(applyPatch(kind.encode(r as Raw), p)) : r;
      });
    } else if (op.op === "del") {
      const gone = new Set<unknown>(op.ids);
      list = list.filter((r) => !gone.has(idOf(r)));
    }
  }
  return list;
}

// ─── one kind of record ───

/** The synchronous view of one kind of record. Lists are the caller's own; the records in them are frozen. */
export class RecordStore<T extends { id: string }> {
  private entries = new Map<string, Entry<T>>();
  private list: T[] | null = null;
  /** Local mode: what `list` was made from. */
  private localRaw: string | null = null;
  /** @internal Local mode: changes that did not fit in localStorage. */
  unsaved: Op[] = [];

  constructor(
    readonly kind: RecordKind<T>,
    private readonly db: RecordDb
  ) {}

  /** Every record, in order. */
  all(): T[] {
    return this.view().slice();
  }

  get size(): number {
    return this.db.mode === "db" ? this.entries.size : this.view().length;
  }

  filter(keep: (r: T) => boolean): T[] {
    return this.view().filter(keep);
  }

  get(id: string): T | undefined {
    if (this.db.mode === "db") return this.decoded(this.entries.get(id));
    return this.view().find((r) => r.id === id);
  }

  /** Done on another computer, and brought in from there. */
  isFromElsewhere(id: string): boolean {
    return !!this.entries.get(id)?.from;
  }

  add(record: T): void {
    const json = JSON.stringify(this.kind.encode(record as unknown as Raw));
    if (this.get(record.id)) this.patch([{ id: record.id, set: JSON.parse(json) as Raw }]);
    else this.db.run({ store: this.kind.name, op: "add", id: record.id, seq: this.nextSeq(), json });
  }

  /** Edit fields (compact form); undefined removes one. Ids that are not there are skipped. */
  patch(items: readonly { id: string; set: Raw }[]): void {
    const store = this.kind.name;
    const known = items
      .filter((p) => this.db.mode === "local" || this.entries.has(p.id))
      .map(({ id, set }): Patch => {
        const unset = Object.keys(set).filter((k) => set[k] === undefined);
        return { id, set: JSON.parse(JSON.stringify(set)) as Raw, ...(unset.length ? { unset } : {}) };
      });
    if (known.length === 0) return;
    if (known.length <= BULK) this.db.run({ store, op: "patch", items: known });
    else if (this.db.mode === "local") this.db.run({ store, op: "patch", items: known }, false);
    else for (let i = 0; i < known.length; i += BULK) this.db.run({ store, op: "patch", items: known.slice(i, i + BULK) }, false);
  }

  delete(ids: readonly string[]): void {
    if (ids.length) this.db.run({ store: this.kind.name, op: "del", ids: [...ids] });
  }

  /** Everything, also the old localStorage copy: the user asked for it. */
  async clear(): Promise<void> {
    const ids = this.db.mode === "db" ? [...this.entries.keys()] : this.view().map((r) => r.id);
    if (ids.length) this.db.run({ store: this.kind.name, op: "del", ids, here: true });
    await this.db.forgetLegacy(this.kind);
  }

  /** The records in the shape every build can import. */
  portable(): Raw[] {
    return this.view().map((r) => this.kind.portable(this.kind.encode(r as unknown as Raw)));
  }

  private nextSeq(): number {
    let last = 0;
    for (const e of this.entries.values()) if (e.seq > last) last = e.seq;
    return Math.max(Date.now(), last + STEP);
  }

  private decoded(e: Entry<T> | undefined): T | undefined {
    if (!e) return undefined;
    if (e.full === undefined) {
      try {
        e.full = deepFreeze(this.kind.decode(JSON.parse(e.json!) as Raw));
        e.json = null;
      } catch (err) {
        e.full = null;
        console.warn(`${this.kind.name}: record ${e.id} can't be read; left as it is.`, err);
      }
    }
    return e.full ?? undefined;
  }

  private view(): readonly T[] {
    if (this.db.mode === "local") return this.localView();
    this.list ??= [...this.entries.values()]
      .sort((a, b) => a.seq - b.seq || (a.id < b.id ? -1 : 1))
      .flatMap((e) => this.decoded(e) ?? []);
    return this.list;
  }

  private localView(): readonly T[] {
    const raw = this.db.readLocal(this.kind.legacyKey);
    if (this.list && raw === this.localRaw) return this.list;
    this.localRaw = raw;
    const list: T[] = [];
    for (const r of applyToArray(parseArray(raw) ?? [], this.unsaved, this.kind)) {
      if (!this.kind.valid(r)) continue;
      try {
        list.push(deepFreeze(this.kind.decode(this.kind.encode(r as Raw))));
      } catch {
        // can't be read: stays in storage
      }
    }
    return (this.list = list);
  }

  /** @internal Forget the list: it is made again on the next read. */
  changed(): void {
    this.list = null;
  }

  /** @internal The rows as read from the database. */
  load(rows: readonly Row[]): void {
    this.entries = new Map(rows.map((r) => [r.id, { id: r.id, seq: r.seq, json: r.json, full: undefined, from: r.from }]));
    this.list = null;
  }

  /** @internal Some rows read again (undefined: no longer there). */
  reload(rows: ReadonlyMap<string, Row | undefined>): void {
    for (const [id, r] of rows)
      if (r) this.entries.set(id, { id, seq: r.seq, json: r.json, full: undefined, from: r.from });
      else this.entries.delete(id);
    this.list = null;
  }

  /** @internal A change, in memory. */
  mirror(op: Op): void {
    if (op.op === "add") {
      if (this.entries.has(op.id)) return;
      const e: Entry<T> = { id: op.id, seq: op.seq, json: op.json, full: undefined };
      this.entries.set(op.id, e);
      const full = this.decoded(e);
      // The usual case, the newest record: no need to sort them all again.
      if (this.list && full && !op.replay) this.list.push(full);
      else this.list = null;
    } else if (op.op === "patch") {
      for (const p of op.items) {
        const e = this.entries.get(p.id);
        const full = this.decoded(e);
        if (!e || !full) continue;
        e.json = JSON.stringify(applyPatch(this.kind.encode(full as unknown as Raw), p));
        e.full = undefined;
      }
      this.list = null;
    } else if (op.op === "del") {
      for (const id of op.ids) this.entries.delete(id);
      this.list = null;
    }
  }
}

// ─── the database ───

export interface RecordDbOptions {
  indexedDB?: () => IDBFactory | undefined;
  /** localStorage is full: free what is only a cache. True if that may help. */
  makeRoom?: () => boolean;
  /** New records are safely stored. */
  onAdded?: () => void;
  startTimeoutMs?: number;
  slowWriteMs?: number;
}

type AnyStore = RecordStore<{ id: string }>;

export class RecordDb {
  /** "db": the mirror over IndexedDB. "local": the old localStorage key (before `ready`, or without IndexedDB). */
  mode: "local" | "db" = "local";
  private stores = new Map<RecordName, AnyStore>();
  private opening: Promise<IDBDatabase> | null = null;
  private starting: Promise<void> | null = null;
  /** The database was not there and has been made. */
  private created = false;
  /** Changes not in the database yet, in order. */
  private queue: Op[] = [];
  /** Counts this tab's changes: one made while reading makes what was read old. */
  private changes = 0;
  /** When something was last changed in this tab (0: nothing yet). */
  changedAt = 0;
  private pumping: Promise<boolean> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private channel: BroadcastChannel | null = null;
  private stale = new Map<RecordName, Set<string> | "all">();
  private refreshing: Promise<void> | null = null;
  private current: StorageProblem | null = null;
  private listeners = new Set<() => void>();
  private readonly tab = Math.random().toString(36).slice(2, 8);
  private counter = 0;

  constructor(private readonly options: RecordDbOptions = {}) {}

  store<T extends { id: string }>(kind: RecordKind<T>): RecordStore<T> {
    const s = new RecordStore(kind, this);
    this.stores.set(kind.name, s as unknown as AnyStore);
    return s;
  }

  // ─── what the user has to know ───

  problem = (): StorageProblem | null => this.current;
  onProblem = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private report(p: StorageProblem | null): void {
    if (this.current?.text === p?.text) return;
    this.current = p;
    for (const l of [...this.listeners]) l();
  }
  private reportWrite(): void {
    const waiting = [...this.queue, ...[...this.stores.values()].flatMap((s) => s.unsaved)];
    const n = waiting.filter((op) => op.op === "add").length;
    const what = n === 0 ? "The last change is" : n === 1 ? "1 new solve or attempt is" : `${n} new solves or attempts are`;
    this.report({
      kind: "write",
      text: `${what} not stored: the browser's storage is full or not answering. You can keep going. Export a backup in Settings before you close this tab.`,
    });
  }
  private clearWriteProblem(): void {
    if (this.current?.kind === "write") this.report(null);
  }

  /** False: this visit shows only part of the history (the database can't be opened). Nothing may be tidied up by it. */
  complete(): boolean {
    return this.mode === "db" || this.readLocal(MOVED_FLAG) !== "1";
  }

  // ─── localStorage, which may be missing or full ───

  /** @internal */
  readLocal(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  private writeLocal(key: string, value: string): boolean {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (err) {
      if (!isQuotaError(err) || !this.options.makeRoom?.()) return false;
      try {
        localStorage.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    }
  }
  private removeLocal(key: string | null): void {
    if (key === null) return;
    try {
      localStorage.removeItem(key);
    } catch {
      // unavailable: nothing was kept there either
    }
  }

  /** @internal The old copy goes last, and only once the deletions are stored: until then, they keep it from coming back. */
  async forgetLegacy(kind: RecordKind<{ id: string }>): Promise<void> {
    if (!(await this.settled())) return;
    this.removeLocal(kind.legacyKey);
    if (this.mode === "db") await this.transact([META], "readwrite", async (tx) => void tx.objectStore(META).delete(kind.name)).catch(() => undefined);
  }

  // ─── the journal ───

  private journal(op: Op): void {
    const body =
      op.op === "add"
        ? `"id":${JSON.stringify(op.id)},"seq":${op.seq},"rec":${op.json}`
        : op.op === "patch"
          ? `"items":${JSON.stringify(op.items)}`
          : `"ids":${JSON.stringify(op.ids)}${op.op === "del" && op.here ? `,"here":true` : ""}`;
    // The keys sort in the order the changes were made.
    const key = `${JOURNAL_PREFIX}${op.t.toString(36)}_${String(this.counter++).padStart(6, "0")}_${this.tab}`;
    if (this.writeLocal(key, `{"op":"${op.op}","store":"${op.store}","t":${op.t},${body}}`)) op.key = key;
    else console.warn("history: no room for the journal in localStorage; this change is safe only once IndexedDB has it.");
  }

  private readJournal(): Op[] {
    const ops: Op[] = [];
    const keys: string[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k?.startsWith(JOURNAL_PREFIX)) keys.push(k);
      }
    } catch {
      return ops;
    }
    for (const key of keys.sort()) {
      try {
        const j = JSON.parse(this.readLocal(key) ?? "null") as Raw | null;
        const store = this.stores.get(j?.store as RecordName);
        if (!j || !store || typeof j.t !== "number") continue;
        const base = { store: store.kind.name, t: j.t, key, replay: true as const };
        if (j.op === "add" && store.kind.valid(j.rec)) ops.push({ ...base, op: "add", id: String(j.id), seq: Number(j.seq), json: JSON.stringify(j.rec) });
        else if (j.op === "patch" && Array.isArray(j.items)) ops.push({ ...base, op: "patch", items: j.items as Patch[] });
        else if (j.op === "del" && Array.isArray(j.ids)) ops.push({ ...base, op: "del", ids: j.ids as string[], ...(j.here === true && { here: true as const }) });
        else if (j.op === "undel" && Array.isArray(j.ids)) ops.push({ ...base, op: "undel", ids: j.ids as string[] });
      } catch {
        // damaged: left there
      }
    }
    return ops;
  }

  // ─── connection ───

  private connect(): Promise<IDBDatabase> {
    if (this.opening) return this.opening;
    const forget = () => {
      if (this.opening === opening) this.opening = null;
    };
    const opening: Promise<IDBDatabase> = new Promise((resolve, reject) => {
      const idb = this.options.indexedDB ? this.options.indexedDB() : typeof indexedDB === "undefined" ? undefined : indexedDB;
      if (!idb) throw new Error("IndexedDB is not available");
      const req = idb.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        this.created = true;
        for (const n of NAMES) req.result.createObjectStore(n, { keyPath: "id" });
        req.result.createObjectStore(DELETED);
        req.result.createObjectStore(META);
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        // Closed by the browser, or for a newer build in another tab: the next use opens it again.
        db.onclose = forget;
        db.onversionchange = () => {
          db.close();
          forget();
        };
        resolve(db);
      };
    });
    this.opening = opening;
    opening.catch(forget);
    return opening;
  }

  /** Run `work` in one transaction; resolves once it has committed. */
  private async transact<R>(stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => Promise<R>): Promise<R> {
    let tx: IDBTransaction;
    for (let again = false; ; again = true) {
      const db = await this.connect();
      try {
        tx = db.transaction(stores, mode, { durability: "strict" });
        break;
      } catch (err) {
        this.opening = null; // a dead connection (closed while the tab was in the background): a new one, once
        if (again) throw err;
      }
    }
    const done = committed(tx);
    done.catch(() => undefined); // may be reported through `work` first
    let result: R;
    try {
      result = await work(tx);
      // Nothing more to come: what was asked for is written even if the tab closes now.
      try {
        tx.commit();
      } catch {
        // an older browser without it: it commits by itself
      }
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // already over
      }
      throw tx.error ?? err;
    }
    await done;
    return result;
  }

  // ─── start ───

  /** Load the history, once. Never fails: without IndexedDB the old localStorage key is used. */
  ready(): Promise<void> {
    return (this.starting ??= this.start());
  }

  private async start(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      this.listen();
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("IndexedDB did not answer")), this.options.startTimeoutMs ?? START_TIMEOUT_MS);
      });
      const { rows, damaged, left } = await Promise.race([this.load(), late]);
      for (const [name, store] of this.stores) store.load(rows.get(name) ?? []);
      this.mode = "db";
      const lost = this.created && this.readLocal(MOVED_FLAG) === "1";
      this.writeLocal(MOVED_FLAG, "1");
      if (damaged > 0)
        this.report({
          kind: "damaged",
          text: `${damaged} old ${damaged === 1 ? "record is" : "records are"} damaged and can't be shown. The rest of your history is here, and the damaged data is kept aside.`,
        });
      if (lost)
        this.report({
          kind: "lost",
          text: "The browser has removed your stored history. What an older copy still had is shown; newer solves are missing. If you have a backup, merge it in Settings.",
        });
      // What could not be applied just now: shown, and tried again.
      for (const op of left) this.stores.get(op.store)!.mirror(op);
      this.queue.push(...left);
      if (left.length) void this.pump();
      if (this.stale.size) void this.refresh();
    } catch (err) {
      console.warn("history: IndexedDB can't be used, falling back to localStorage.", err);
      if (!this.complete())
        this.report({
          kind: "unavailable",
          text: "Your full history can't be opened right now, so some solves are missing here. They are not deleted. New solves are kept and joined to the others later. Try reloading the page.",
        });
    } finally {
      clearTimeout(timer);
    }
  }

  private async load(): Promise<{ rows: Map<RecordName, Row[]>; damaged: number; left: Op[] }> {
    // 1. Changes an earlier visit did not get into the database.
    await this.connect();
    let left = this.readJournal();
    if (left.length) {
      try {
        await this.commit(left);
        for (const op of left) this.removeLocal(op.key);
        left = [];
      } catch (err) {
        console.warn("history: could not apply the journal; tried again later.", err);
      }
    }
    // 2. The old localStorage copy, if it changed since it was last taken over.
    let damaged = 0;
    const rows = new Map<RecordName, Row[]>();
    for (const [name, store] of this.stores) {
      const { added, meta, bad } = await this.takeOver(store.kind);
      damaged += bad;
      const read = await this.transact([name], "readonly", (tx) => request(tx.objectStore(name).getAll() as IDBRequest<Row[]>));
      if (meta) {
        const by = new Map(read.map((r) => [r.id, r.json]));
        const wrong = added.filter((r) => by.get(r.id) !== r.json);
        if (wrong.length) {
          // Not left there: the next start would take them for good ones.
          await this.transact([name], "readwrite", async (tx) => wrong.forEach((r) => void tx.objectStore(name).delete(r.id)));
          throw new Error(`${name}: the copy of ${wrong.length} records does not match`);
        }
        await this.transact([META], "readwrite", async (tx) => void tx.objectStore(META).put(meta, name));
        // A LATER RELEASE can drop the old copy here: when takeOver finds `print` already noted by an
        // earlier start (nothing new in the old key, so no older build is in use), remove store.kind.legacyKey.
      }
      rows.set(name, read);
    }
    return { rows, damaged, left };
  }

  /** Add what the old key has and the database lacks. `meta`: to be noted once the copy has been checked. */
  private async takeOver(kind: RecordKind<{ id: string }>): Promise<{ added: Row[]; meta: Meta | null; bad: number }> {
    const none = { added: [], meta: null, bad: 0 };
    const raw = this.readLocal(kind.legacyKey);
    if (raw === null) return none;
    const print = fingerprint(raw);
    const before = await this.transact([META], "readonly", (tx) => request(tx.objectStore(META).get(kind.name) as IDBRequest<Meta | undefined>));
    if (before?.print === print) return none;

    // From here on the database may hold a copy: should this start fail, deletions and edits must reach it.
    if (this.readLocal(MOVED_FLAG) === null) this.writeLocal(MOVED_FLAG, "0");

    const list = parseArray(raw);
    const good: Raw[] = [];
    const bad: unknown[] = list ? [] : [raw];
    const first = new Map<unknown, unknown>();
    for (const r of list ?? []) {
      if (!kind.valid(r)) bad.push(r);
      else if (!first.has(idOf(r))) {
        first.set(idOf(r), r);
        good.push(r as Raw);
      } else if (JSON.stringify(first.get(idOf(r))) !== JSON.stringify(r)) bad.push(r); // another record under the same id
    }
    const seqs = sequence(good);
    const at = Date.now();
    const kept = before?.damaged ?? [];
    const known = new Set(kept.map((d) => JSON.stringify(d)));
    const fresh = bad.filter((d) => !known.has(JSON.stringify(d)));

    const added = await this.transact([kind.name, DELETED], "readwrite", async (tx) => {
      const store = tx.objectStore(kind.name);
      const [here, deleted] = await Promise.all([request(store.getAllKeys()), request(tx.objectStore(DELETED).getAllKeys())]);
      const skip = new Set<unknown>(here);
      const gone = new Set<unknown>(deleted);
      const out: Row[] = [];
      good.forEach((r, i) => {
        const id = r.id as string;
        if (skip.has(id) || gone.has(tombstone(kind.name, id))) return;
        skip.add(id);
        const row: Row = { id, seq: seqs[i], at, json: JSON.stringify(kind.encode(r)) };
        store.put(row);
        out.push(row);
      });
      return out;
    });
    if (added.length) this.channel?.postMessage({ store: kind.name, ids: "all" });
    return { added, meta: { print, at, damaged: [...kept, ...fresh] }, bad: fresh.length };
  }

  // ─── changes ───

  /** @internal */
  run(change: Change, journal = true): void {
    const op: Op = { ...change, t: Date.now(), key: null };
    this.changedAt = op.t;
    const store = this.stores.get(op.store)!;
    if (this.mode === "db") {
      if (journal) this.journal(op);
      this.changes++;
      store.mirror(op);
      this.queue.push(op);
      void this.pump();
      return;
    }
    // A history moved or copied before must learn of deletions and edits; new records it finds in the old key.
    if (journal && op.op !== "add" && this.readLocal(MOVED_FLAG) !== null) this.journal(op);
    store.unsaved.push(op);
    this.saveLocal(store);
  }

  private saveLocal(store: AnyStore): void {
    const { legacyKey, name } = store.kind;
    const raw = this.readLocal(legacyKey);
    let list = parseArray(raw);
    // Not readable at all: never written over without a copy.
    if (!list && this.writeLocal(`nact_damaged_${name}`, raw!)) list = [];
    const saved = !!list && this.writeLocal(legacyKey, JSON.stringify(applyToArray(list, store.unsaved, store.kind)));
    store.changed();
    if (!saved) {
      this.reportWrite();
      return;
    }
    const added = store.unsaved.some((op) => op.op === "add");
    store.unsaved = [];
    if (this.localSettled()) this.clearWriteProblem();
    if (added) this.options.onAdded?.();
  }
  private localSettled = (): boolean => [...this.stores.values()].every((s) => s.unsaved.length === 0);

  /** Try again to store what failed (the notice's button; it also happens by itself). */
  retry(): void {
    if (this.mode === "db") void this.pump();
    else for (const s of this.stores.values()) if (s.unsaved.length) this.saveLocal(s);
  }

  /** Resolves when everything asked for so far is stored (false: it could not be). */
  async settled(): Promise<boolean> {
    if (this.mode === "local") return this.localSettled();
    while (this.queue.length) if (!(await this.pump())) return false;
    return true;
  }

  /** One transaction at a time, so changes arrive in the order they were made, also after a failure. */
  private pump(): Promise<boolean> {
    if (!this.pumping)
      this.pumping = this.drain().then((ok) => {
        this.pumping = null;
        if (ok && this.queue.length) return this.pump();
        if (this.stale.size) void this.refresh();
        return ok;
      });
    return this.pumping;
  }

  private async drain(): Promise<boolean> {
    clearTimeout(this.retryTimer);
    while (this.queue.length) {
      // One step of a bulk edit a transaction: a big one must not hold a solve back for long.
      const bulk = this.queue.findIndex((op) => op.op === "patch" && op.items.length === BULK);
      const ops = bulk < 0 ? this.queue.slice() : this.queue.slice(0, bulk + 1);
      const slow = setTimeout(() => this.reportWrite(), this.options.slowWriteMs ?? SLOW_WRITE_MS);
      try {
        await this.commit(ops);
      } catch (err) {
        console.error("history: could not be written; kept in memory and tried again.", err);
        this.reportWrite();
        this.retryTimer = setTimeout(() => void this.pump(), RETRY_MS);
        return false;
      } finally {
        clearTimeout(slow);
      }
      this.queue.splice(0, ops.length);
      for (const op of ops) this.removeLocal(op.key);
      this.announce(ops);
      if (ops.some((op) => op.op === "add")) this.options.onAdded?.();
    }
    this.clearWriteProblem();
    return true;
  }

  private commit(ops: readonly Op[]): Promise<void> {
    return this.transact([...NAMES, DELETED], "readwrite", async (tx) => {
      const deleted = tx.objectStore(DELETED);
      for (const op of ops) {
        // Another tab has stored it meanwhile, and may have changed the record since.
        if (op.replay && op.key !== null && this.readLocal(op.key) === null) continue;
        const store = tx.objectStore(op.store);
        if (op.op === "add" && op.key === null && !op.replay) {
          // No room for its journal (localStorage full): written without a question first, so a tab closed right after can't lose it. Its id is new.
          store.put({ id: op.id, seq: op.seq, at: op.t, json: op.json } satisfies Row);
        } else if (op.op === "add") {
          const [gone, here] = await Promise.all([request(deleted.getKey(tombstone(op.store, op.id))), request(store.getKey(op.id))]);
          if (gone === undefined && here === undefined) store.put({ id: op.id, seq: op.seq, at: op.t, json: op.json } satisfies Row);
        } else if (op.op === "patch") {
          for (const p of op.items) {
            const row = await request(store.get(p.id) as IDBRequest<Row | undefined>);
            if (!row || (op.replay && row.at > op.t)) continue;
            const next: Row = { ...row, at: op.t, json: JSON.stringify(applyPatch(JSON.parse(row.json) as Raw, p)) };
            if (next.from && [...Object.keys(p.set), ...(p.unset ?? [])].some((k) => OWN_EDIT.includes(k))) next.mine = true;
            store.put(next);
          }
        } else if (op.op === "undel") for (const id of op.ids) deleted.delete(tombstone(op.store, id));
        else
          for (const id of op.ids) {
            store.delete(id);
            deleted.put(op.here ? ({ at: op.t, here: true } satisfies Gone) : op.t, tombstone(op.store, id));
          }
      }
    });
  }

  // ─── import and merge ───

  /**
   * Records from a backup, all or nothing (it rejects, and nothing has changed).
   * "replace": they become the whole history. "merge": they are added, in the
   * order of time; records already here stay as they are. A record deleted
   * here before comes back: the user asked for it.
   */
  async importRecords(data: Partial<Record<RecordName, readonly unknown[]>>, how: "replace" | "merge"): Promise<void> {
    const names = NAMES.filter((n) => data[n] !== undefined && this.stores.has(n));
    if (names.length === 0) return;
    this.changedAt = Date.now();
    if (this.mode === "local") return this.importLocal(data, names, how);
    if (!(await this.settled())) throw new DOMException("the storage is full or not answering", "QuotaExceededError");
    const now = await this.transact([...NAMES, DELETED], "readwrite", async (tx) => {
      const out = new Map<RecordName, Row[]>();
      const at = Date.now();
      const deleted = tx.objectStore(DELETED);
      for (const name of names) {
        const { kind } = this.stores.get(name)!;
        const store = tx.objectStore(name);
        const raws = data[name]!.filter((r) => kind.valid(r)) as Raw[];
        const rows = await request(store.getAll() as IDBRequest<Row[]>);
        const have = new Set(rows.map((r) => r.id));
        // where a record is from, and that this computer keeps it as well: lost, nobody would save it any more
        const from = new Map(rows.flatMap((r) => (r.from ? [[r.id, { from: r.from, ...(r.mine && { mine: r.mine }) }] as const] : [])));
        // A deletion taken back is older than this, whatever the clock of the computer it came from says.
        const [goneKeys, goneValues] = await Promise.all([request(deleted.getAllKeys()), request(deleted.getAll() as IDBRequest<(number | Gone)[]>)]);
        const goneAt = new Map(goneKeys.map((k, i) => [String(k), Number(typeof goneValues[i] === "number" ? goneValues[i] : (goneValues[i] as Gone)?.at) || 0]));
        let seqs: number[];
        if (how === "replace") {
          store.clear();
          for (const id of have) deleted.put({ at, here: true } satisfies Gone, tombstone(name, id));
          have.clear();
          seqs = sequence(raws);
        } else {
          // Without a date: after the others without one, before all that have one.
          let undated = rows.reduce((m, r) => (r.seq < FIRST_DATE && r.seq > m ? r.seq : m), 0);
          seqs = raws.map((r) => dateOf(r) ?? ++undated);
        }
        raws.forEach((r, i) => {
          const id = r.id as string;
          if (have.has(id)) return;
          have.add(id);
          store.put({ id, seq: seqs[i], at, json: JSON.stringify(kind.encode(r)), kept: Math.max(at, goneAt.get(tombstone(name, id)) ?? 0), ...from.get(id) } satisfies Row);
          deleted.delete(tombstone(name, id));
        });
        out.set(name, await request(store.getAll() as IDBRequest<Row[]>));
      }
      return out;
    });
    // Shown from here on, whatever else is going on: callers tidy up by what they see. Changes made meanwhile come after.
    this.changes++;
    for (const [name, rows] of now) {
      this.stores.get(name)!.load(rows);
      this.channel?.postMessage({ store: name, ids: "all" });
    }
    for (const op of this.queue) if (now.has(op.store)) this.stores.get(op.store)!.mirror(op);
  }

  private importLocal(data: Partial<Record<RecordName, readonly unknown[]>>, names: readonly RecordName[], how: "replace" | "merge"): void {
    const undo: [string, string | null][] = [];
    // The database may have deleted some of these before: the next start that opens it must take them.
    if (this.readLocal(MOVED_FLAG) !== null)
      for (const name of names) {
        const { kind } = this.stores.get(name)!;
        const ids = data[name]!.filter((r) => kind.valid(r)).map((r) => (r as Raw).id as string);
        const op: Op = { store: name, op: "undel", ids, t: Date.now(), key: null };
        if (ids.length) this.journal(op);
        if (op.key !== null) undo.push([op.key, null]);
        else if (ids.length) {
          for (const [key] of undo) this.removeLocal(key);
          throw new DOMException("not enough storage", "QuotaExceededError");
        }
      }
    for (const name of names) {
      const { kind, unsaved } = this.stores.get(name)!;
      const raws = (data[name]!.filter((r) => kind.valid(r)) as Raw[]).map((r) => kind.portable(kind.encode(r)));
      const before = this.readLocal(kind.legacyKey);
      let list: unknown[] = raws;
      if (how === "merge") {
        const here = applyToArray(parseArray(before) ?? [], unsaved, kind);
        const have = new Set(here.map(idOf));
        const time = (r: unknown) => dateOf((r ?? {}) as Raw) ?? 0;
        list = [...here, ...raws.filter((r) => !have.has(r.id))].sort((a, b) => time(a) - time(b));
      }
      if (!this.writeLocal(kind.legacyKey, JSON.stringify(list))) {
        for (const [key, value] of undo)
          if (value === null) this.removeLocal(key);
          else this.writeLocal(key, value);
        throw new DOMException("not enough storage", "QuotaExceededError");
      }
      undo.push([kind.legacyKey, before]);
    }
    for (const name of names) {
      const store = this.stores.get(name)!;
      store.unsaved = [];
      store.changed();
    }
    if (this.localSettled()) this.clearWriteProblem();
  }

  // ─── other tabs ───

  /** Reads what a worker has just written (services/githubSync), and resolves once it is shown here. */
  async learnt(changed: Iterable<readonly [RecordName, readonly string[]]>): Promise<void> {
    if (this.mode !== "db") return;
    await this.settled();
    for (const [name, ids] of changed) this.markStale(name, ids);
    await this.refresh();
  }

  private listen(): void {
    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel(DB_NAME);
      this.channel.onmessage = (e: MessageEvent<{ store: RecordName; ids: string[] | "all" }>) => {
        this.markStale(e.data.store, e.data.ids);
        void this.refresh();
      };
    }
    // A page the browser had frozen heard nothing in the meantime.
    if (typeof window !== "undefined" && typeof window.addEventListener === "function")
      window.addEventListener("pageshow", (e) => {
        if (!e.persisted) return;
        for (const n of this.stores.keys()) this.markStale(n, "all");
        void this.refresh();
      });
  }

  private announce(ops: readonly Op[]): void {
    if (!this.channel) return;
    const by = new Map<RecordName, string[]>();
    for (const op of ops) {
      const ids = op.op === "add" ? [op.id] : op.op === "patch" ? op.items.map((p) => p.id) : op.ids;
      by.set(op.store, (by.get(op.store) ?? []).concat(ids));
    }
    for (const [store, ids] of by) this.channel.postMessage({ store, ids });
  }

  private markStale(name: RecordName, ids: Iterable<string> | "all"): void {
    const now = this.stale.get(name);
    this.stale.set(name, ids === "all" || now === "all" ? "all" : new Set([...(now ?? []), ...ids]));
  }

  /** Read again what another tab (or an import) changed. This tab's own changes go first: they are newer than what would be read. */
  private refresh(): Promise<void> {
    if (this.mode !== "db") return Promise.resolve(); // start() calls again
    return (this.refreshing ??= this.rereadStale().finally(() => (this.refreshing = null)));
  }

  private async rereadStale(): Promise<void> {
    await null;
    try {
      while (this.stale.size) {
        if (this.queue.length) return; // pump() calls again
        const [name, ids] = [...this.stale][0];
        this.stale.delete(name);
        const before = this.changes;
        const rows = await this.transact([name], "readonly", async (tx) => {
          const s = tx.objectStore(name);
          if (ids === "all") return request(s.getAll() as IDBRequest<Row[]>);
          const list = [...ids];
          const found = await Promise.all(list.map((id) => request(s.get(id) as IDBRequest<Row | undefined>)));
          return new Map(list.map((id, i) => [id, found[i]]));
        });
        // Changed here while reading: read again.
        if (this.changes !== before) this.markStale(name, ids);
        else if (Array.isArray(rows)) this.stores.get(name)?.load(rows);
        else this.stores.get(name)?.reload(rows);
      }
    } catch (err) {
      console.warn("history: could not read another tab's changes.", err);
    }
  }

  /** Close the connection and stop listening (tests: the tab is closed). */
  close(): void {
    clearTimeout(this.retryTimer);
    this.channel?.close();
    this.channel = null;
    void this.opening?.then((db) => db.close()).catch(() => undefined);
    this.opening = null;
  }
}
