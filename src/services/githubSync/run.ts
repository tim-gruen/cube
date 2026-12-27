/**
 * One round with the repository, in a worker (sync.worker.ts) or in a test:
 *
 *   1. what the other computers did comes in (if wanted): files that changed
 *      since they were read last;
 *   2. this computer's folder is made anew in memory and compared by the
 *      names git gives the files; what differs is sent, state.json last.
 *
 * Nothing it notes is needed for being right: without any note everything is
 * read and compared again, and a record that is there is skipped. So it may
 * break off anywhere, and the next round goes on.
 *
 * WHAT IS THERE AND NOT HERE. Before a file of this computer is replaced by
 * one that holds less, or that another round wrote, the old one is read: a
 * record in it that is neither here nor deleted here was lost by the browser,
 * and is taken back.
 */

import { readSettings } from "../../logic/backupKeys";
import { type Deletion, type Device, FORMAT, ROOT, type StateFile, folderOf, gitSha, makeFiles, parseLines, readDeletions, readState } from "../../logic/githubSync/files";
import type { Raw, RecordName } from "../dbRecords";
import { type Change, type Entry, type GitHub, type Head, SyncError } from "./api";
import type { Known, SyncStore } from "./store";

/** Sent in one commit, characters: a slow line has to manage it in one call. */
const BATCH_CHARS = 1_500_000;
const BATCH_FILES = 80;
/** Files read at the same time, and put into the database together. */
const AT_ONCE = 6;
const CHUNK = 24;
/** Somebody else moved the branch: tried again this often. */
const TRIES = 6;

export interface SyncInput {
  device: Device;
  /** localStorage as it lies there (dbBackup settingsAsStored). */
  settings: Record<string, string>;
  app: string;
  /** Also bring in what was done on the other computers. */
  bring: boolean;
}
export interface FromOther {
  name: string;
  solves: number;
  tries: number;
  deleted: number;
}
export interface SyncResult {
  savedAt: number;
  /** Something was sent. */
  sent: boolean;
  solves: number;
  tries: number;
  others: FromOther[];
  /** The other computers there are, by name. */
  computers: string[];
  /** Records the browser had lost, taken back from this computer's own folder. */
  tookBack: number;
  tracksIn: number;
  /** What the other computers did could not be stored here (no room): it is still there, and comes the next time. */
  notIn: boolean;
  /** A computer whose newer version of the site writes what this one can't read. */
  newer: string | null;
}
export interface SyncHelp {
  /** The sessions some new solves belong to; answers which session here each of them is. */
  sessions: (list: unknown[]) => Promise<Record<string, string>>;
  /** What another computer has beside its records: plans of past days, check-ups. */
  extras: (data: Record<string, unknown>) => Promise<void>;
  /** Resolves when nobody is solving: only then the pages are told of new records. */
  free: () => Promise<void>;
  changed: (store: RecordName, ids: string[]) => void;
  wait: (ms: number) => Promise<void>;
  now: () => number;
}

type Notes = Record<string, Known>;

async function inBatches<A, B>(list: readonly A[], work: (a: A) => Promise<B>): Promise<B[]> {
  const out: B[] = [];
  for (let i = 0; i < list.length; i += AT_ONCE) out.push(...(await Promise.all(list.slice(i, i + AT_ONCE).map(work))));
  return out;
}

export async function syncRun(api: GitHub, store: SyncStore, input: SyncInput, help: SyncHelp): Promise<SyncResult> {
  const { id } = await api.open();
  // another repository: what was read from the last one says nothing about it
  if ((await store.note<number>("repo")) !== id) {
    await store.setNote("known", {});
    await store.setNote("repo", id);
  }
  // the browser has lost the history but not the notes: all of it is to be read again
  const history = await store.history();
  if ((await store.note<string>("history")) !== history) {
    await store.setNote("known", {});
    await store.setNote("history", history);
  }
  if ((await store.note<number>("unshared")) === undefined) await store.setNote("unshared", (await store.all()).deletions.reduce((m, d) => (d.from ? m : Math.max(m, d.at)), 0));
  let head = await api.head();
  const others = new Map<string, FromOther>();
  const result: SyncResult = { savedAt: 0, sent: false, solves: 0, tries: 0, others: [], computers: [], tookBack: 0, tracksIn: 0, notIn: false, newer: null };
  await ownDeletionsBack(api, store, head, input.device);
  if (input.bring)
    try {
      await bringIn(api, store, head, input, help, others, result);
    } catch (err) {
      if (err instanceof SyncError) throw err;
      // no room here for what is new: all the more reason to save what there is
      result.notIn = true;
    }
  for (let n = 1; ; n++) {
    if (await send(api, store, head, input, help, result)) break;
    if (n >= TRIES) throw new SyncError("conflict");
    await help.wait(200 * n + Math.random() * 800 * n);
    head = await api.head();
  }
  result.others = [...others.values()].filter((o) => o.solves + o.tries + o.deleted > 0);
  result.savedAt = help.now();
  return result;
}

/** A list in this computer's folder that it does not know: the browser has lost its own. Before anything comes in, or what was deleted would come again. */
async function ownDeletionsBack(api: GitHub, store: SyncStore, head: Head, device: Device): Promise<void> {
  const path = `${ROOT}${device.id}/deleted.jsonl`;
  const there = head.files.find((f) => f.path === path);
  const known = (await store.note<Notes>("known")) ?? {};
  if (there && known[path]?.sha !== there.sha) await store.addDeletions(readDeletions(await api.read(there.sha)));
}

// ─── from the other computers ───

async function bringIn(api: GitHub, store: SyncStore, head: Head, input: SyncInput, help: SyncHelp, others: Map<string, FromOther>, result: SyncResult): Promise<void> {
  const known = (await store.note<Notes>("known")) ?? {};
  const folders = new Map<string, Entry[]>();
  for (const f of head.files) {
    const folder = folderOf(f.path);
    if (folder && folder !== input.device.id) folders.set(folder, [...(folders.get(folder) ?? []), f]);
  }
  for (const [folder, files] of folders) {
    const root = `${ROOT}${folder}/`;
    const at = (name: string) => files.find((f) => f.path === root + name);
    const isNew = (f: Entry | undefined): f is Entry => !!f && known[f.path]?.sha !== f.sha;
    const stateFile = at("state.json");
    // its first save is still under way: next time
    if (!stateFile) continue;
    const fresh = files.filter((f) => isNew(f) && /\/(solves|tries|tracks)\/[^/]+\.jsonl$/.test(f.path));
    const deleted = at("deleted.jsonl");
    // no list any more: everything it had deleted is there again
    const listGone = !deleted && known[`${root}deleted.jsonl`] !== undefined;
    /** Files there were, and are no more. */
    const vanished = Object.keys(known).filter((p) => p.startsWith(root) && /\/(solves|tries)\//.test(p) && !files.some((f) => f.path === p));
    const state = isNew(stateFile) || fresh.length || isNew(deleted) || listGone || vanished.length ? readState(await api.read(stateFile.sha)) : null;
    result.computers.push(state?.device.name ?? (await store.note<string>(`name:${folder}`)) ?? folder);
    if (!state) continue;
    await store.setNote(`name:${folder}`, state.device.name);
    if (state.v > FORMAT) {
      result.newer = state.device.name;
      continue;
    }
    const got: FromOther = { name: state.device.name, solves: 0, tries: 0, deleted: 0 };
    others.set(folder, got);
    const noted = async (list: readonly { path: string; sha: string; n: number }[]) => {
      for (const { path, sha, n } of list) known[path] = { sha, n };
      await store.setNote("known", known);
    };

    if (isNew(deleted) || listGone) {
      const list: Deletion[] = deleted ? readDeletions(await api.read(deleted.sha)) : [];
      await help.free();
      const gone = await store.deleteAs(folder, list);
      await store.dropTracks(gone.filter((g) => g.store === "solves").map((g) => g.id));
      got.deleted += gone.length;
      for (const name of ["solves", "attempts"] as const) tell(help, name, gone.filter((g) => g.store === name).map((g) => g.id));
      if (deleted) await noted([{ ...deleted, n: list.length }]);
      else {
        delete known[`${root}deleted.jsonl`];
        await store.setNote("known", known);
      }
    }

    /** By kind: what the days hold now of which there was more. */
    const less = { solves: new Map<string, Set<string>>(), tries: new Map<string, Set<string>>() };
    const dayOf = (path: string) => path.split("/").at(-1)!.replace(".jsonl", "");
    for (const p of vanished) less[p.startsWith(`${root}solves/`) ? "solves" : "tries"].set(dayOf(p), new Set());

    // solves first: a track is kept only with its solve
    for (const kind of ["solves", "tries", "tracks"] as const) {
      const list = fresh.filter((f) => f.path.startsWith(`${root}${kind}/`));
      for (let i = 0; i < list.length; i += CHUNK) {
        const read = await inBatches(list.slice(i, i + CHUNK), async (f) => ({ ...f, list: parseLines(await api.read(f.sha)) }));
        const all = read.flatMap((r) => r.list);
        if (kind === "tracks") result.tracksIn += await store.addTracks(all);
        else {
          const name: RecordName = kind === "solves" ? "solves" : "attempts";
          let fit = await store.unknown(name, all);
          if (fit.length) {
            await help.free();
            if (kind === "solves") fit = await inSessions(fit, state, help);
            const ids = await store.add(name, fit, folder, help.now());
            got[kind] += ids.length;
            tell(help, name, ids);
          }
        }
        if (kind !== "tracks") for (const r of read) if ((known[r.path]?.n ?? 0) > r.list.length) less[kind].set(dayOf(r.path), new Set(r.list.map((x) => String(x.id))));
        if (kind !== "tracks" && less[kind].size) {
          await store.keepMissing(kind === "solves" ? "solves" : "attempts", folder, less[kind]);
          less[kind].clear();
        }
        await noted(read.map((r) => ({ path: r.path, sha: r.sha, n: r.list.length })));
      }
    }
    if (vanished.length) {
      for (const kind of ["solves", "tries"] as const) if (less[kind].size) await store.keepMissing(kind === "solves" ? "solves" : "attempts", folder, less[kind]);
      for (const p of vanished) delete known[p];
      await store.setNote("known", known);
    }
    if (isNew(stateFile)) {
      await help.extras(state.data);
      await noted([{ ...stateFile, n: 1 }]);
    }
  }
}
const tell = (help: SyncHelp, store: RecordName, ids: string[]) => {
  if (ids.length) help.changed(store, ids);
};
/** The solves with their sessions as they are called here. The sessions are there before any solve points at one. */
async function inSessions(solves: Raw[], state: Pick<StateFile, "data">, help: SyncHelp): Promise<Raw[]> {
  const want = new Set(solves.map((s) => s.sessionId));
  const theirs = (Array.isArray(state.data.nact_sessions) ? state.data.nact_sessions : []).filter((s) => want.has((s as Raw | null)?.id)) as Raw[];
  // one it does not know itself: into the first one here, or nobody would ever see the solve
  const lost = [...want].filter((id) => !theirs.some((s) => s.id === id)).map((id) => ({ id, name: "Main" }));
  const map = await help.sessions([...theirs, ...lost]);
  return solves.map((s) => (typeof s.sessionId === "string" && map[s.sessionId] ? { ...s, sessionId: map[s.sessionId] } : s));
}

// ─── to the repository ───

/** False: the branch moved on; look again. */
async function send(api: GitHub, store: SyncStore, start: Head, input: SyncInput, help: SyncHelp, result: SyncResult): Promise<boolean> {
  const { device } = input;
  const root = `${ROOT}${device.id}/`;
  const there = new Map(start.files.filter((f) => f.path.startsWith(root)).map((f) => [f.path, f.sha]));
  // only a folder that is complete keeps what came from it
  const others = new Set(start.files.filter((f) => f.path.endsWith("/state.json")).flatMap((f) => folderOf(f.path) ?? []).filter((f) => f !== device.id));
  const known = (await store.note<Notes>("known")) ?? {};
  const data = readSettings(input.settings);
  const statePath = `${root}state.json`;
  // not as it was left: somebody changed it, or a newer page of this computer did
  const touched = there.has(statePath) && (await store.note<string>("stateSha")) !== there.get(statePath);
  if (touched && (readState(await api.read(there.get(statePath)!))?.v ?? 0) > FORMAT) throw new SyncError("old");
  const unshared = await store.note<number>("unshared");
  const make = async () => {
    const { rows, deletions } = await store.all();
    const made = makeFiles({ device, rows, deletions, tracks: await store.tracks(), data, app: input.app, others, unshared });
    const shas = new Map<string, string>();
    for (const [path, f] of made.files) shas.set(path, await gitSha(f.text));
    return { made, shas };
  };
  let { made, shas } = await make();

  // 1. does the repository hold something of ours that is not here?
  let took = 0;
  for (const kind of ["solves", "tries", "tracks"] as const) {
    const doubtful = [...there].filter(([path, sha]) => {
      if (!path.startsWith(`${root}${kind}/`) || shas.get(path) === sha) return false;
      const last = known[path];
      return !last || last.sha !== sha || (made.files.get(path)?.n ?? 0) < last.n;
    });
    if (!doubtful.length) continue;
    const old = (await inBatches(doubtful, ([, sha]) => api.read(sha))).flatMap(parseLines);
    if (kind === "tracks") {
      took += await store.addTracks(old);
      continue;
    }
    const name: RecordName = kind === "solves" ? "solves" : "attempts";
    const lost = await store.unknown(name, old);
    if (!lost.length) continue;
    await help.free();
    const mine = { data: { nact_sessions: data.nact_sessions } };
    const ids = await store.add(name, kind === "solves" ? await inSessions(lost, mine, help) : lost, null, help.now());
    result.tookBack += ids.length;
    took += ids.length;
    tell(help, name, ids);
  }
  if (took) ({ made, shas } = await make());

  // 2. what differs
  const changes: (Change & { chars: number })[] = [];
  for (const [path, f] of made.files) if (there.get(path) !== shas.get(path)) changes.push({ path, text: f.text, chars: f.text.length });
  for (const path of there.keys()) if (path !== `${root}state.json` && !made.files.has(path)) changes.push({ path, gone: true, chars: 0 });
  // deletions first: nobody shall see a day without a solve and no word of why
  changes.sort((a, b) => Number(b.path.endsWith("/deleted.jsonl")) - Number(a.path.endsWith("/deleted.jsonl")) || (a.path < b.path ? -1 : 1));

  const write = (list: readonly Change[]) => {
    for (const c of list)
      if ("gone" in c) delete known[c.path];
      else if (made.files.has(c.path)) known[c.path] = { sha: shas.get(c.path)!, n: made.files.get(c.path)!.n };
    return store.setNote("known", known);
  };
  // written by a round that did not hear it had worked
  const same = [...made.files].filter(([path]) => there.get(path) === shas.get(path) && known[path]?.sha !== shas.get(path));
  if (same.length) {
    for (const [path, f] of same) known[path] = { sha: shas.get(path)!, n: f.n };
    await store.setNote("known", known);
  }

  // the time alone is no reason to save
  const plain = await gitSha(made.state(0));
  result.solves = made.solves;
  result.tries = made.tries;
  if (!changes.length && there.has(statePath) && !touched && (await store.note<string>("state")) === plain) return true;

  // it may have waited long since it was asked: is it still private?
  await api.open();
  const state = made.state(help.now());
  const what = `${device.name}: ${count(made.solves, "solve")}, ${count(made.tries, "try", "tries")}`;
  let on: Pick<Head, "commit" | "tree"> = start;
  while (true) {
    const batch: Change[] = [];
    for (let chars = 0; changes.length && batch.length < BATCH_FILES && (!batch.length || chars + changes[0].chars <= BATCH_CHARS); ) {
      const { chars: c, ...next } = changes.shift()!;
      chars += c;
      batch.push(next as Change);
    }
    const last = !changes.length;
    if (last) batch.push({ path: statePath, text: state });
    const next = await api.commit(on, batch, last ? what : `${device.name}: a part of the first save`);
    if (!next) return false;
    on = next;
    result.sent = true;
    await write(batch);
    if (last) break;
  }
  await store.setNote("state", plain);
  await store.setNote("stateSha", await gitSha(state));
  return true;
}
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
