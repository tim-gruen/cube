/**
 * The record database against a real IndexedDB implementation (fake-indexeddb).
 * A "tab" is a RecordDb of its own; tabs share the database and localStorage.
 */
import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import "../testSetup";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { ATTEMPT_KIND, SOLVE_KIND, encodeSolve } from "./dbKinds";
import { MOVED_FLAG, type Raw, RecordDb, type RecordDbOptions } from "./dbRecords";
import type { SolveRecord } from "../types/solve";
import type { TrainerAttempt } from "../types/trainer";

const T = 1_796_000_000_000;
const OLD = "nact_solves";

const solve = (id: string, over: Partial<SolveRecord> = {}): SolveRecord => ({
  id,
  sessionId: "s1",
  method: "CFOP",
  startMethod: "cube-move",
  stopMethod: "cube-solved",
  timerStartedAt: 5000,
  firstMoveAt: 5100,
  timeToFirstMoveMs: 100,
  endedAt: T,
  timeMs: 1000,
  scramble: "R U",
  scrambleMoves: ["R", "U"],
  moves: [{ move: "R", timestamp: 5100, relativeMs: 100, phase: "active" }],
  reducedMoves: ["R"],
  moveCount: 1,
  tps: 1,
  cfop: [],
  roux: [],
  lbl: [],
  isDNF: false,
  ...over,
});
const attempt = (id: string, over: Partial<TrainerAttempt> = {}): TrainerAttempt => ({
  id,
  endedAt: T,
  type: "cross",
  face: "D",
  targetLength: 3,
  scramble: "R U",
  timeMs: 900,
  moves: [
    { move: "R", timestamp: 7000.25, relativeMs: 0, phase: "active" },
    { move: "U", timestamp: 7250.5, relativeMs: 250.25, phase: "active" },
  ],
  moveCount: 2,
  optimalLength: 2,
  overhead: 0,
  isDNF: false,
  ...over,
});

let idb: IDBFactory;
let open: RecordDb[];
let quiet: ReturnType<typeof spyOn>[];

async function tab(options: RecordDbOptions = {}) {
  const db = new RecordDb({ indexedDB: () => idb as unknown as globalThis.IDBFactory, ...options });
  const solves = db.store(SOLVE_KIND);
  const attempts = db.store(ATTEMPT_KIND);
  open.push(db);
  await db.ready();
  return { db, solves, attempts, ids: () => solves.all().map((s) => s.id) };
}
const noIdb: RecordDbOptions = { indexedDB: () => undefined };

/** What an older build has in localStorage, and how it saves. */
const oldList = (): Raw[] => JSON.parse(localStorage.getItem(OLD) ?? "[]");
const oldSet = (list: unknown[]) => localStorage.setItem(OLD, JSON.stringify(list));
const oldBuildSaves = (s: SolveRecord) => oldSet([...oldList(), encodeSolve(s as unknown as Raw)]);
const journal = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) => k.startsWith("nact_journal_"));

/** Writes to IndexedDB fail while `when` says so. */
function failPut(when: (store: string, value: { id?: string }, key?: unknown) => boolean): () => void {
  const real = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: { id?: string }, key?: unknown) {
    if (when((this as unknown as { name: string }).name, value, key)) throw new DOMException("full", "QuotaExceededError");
    return real.call(this, value, key as never);
  } as typeof real;
  return () => (IDBObjectStore.prototype.put = real);
}
function failSetItem(when: (key: string) => boolean): () => void {
  const real = localStorage.setItem;
  localStorage.setItem = function (key: string, value: string) {
    if (when(key)) throw new DOMException("full", "QuotaExceededError");
    real.call(localStorage, key, value);
  };
  return () => (localStorage.setItem = real);
}
async function until(check: () => boolean) {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5));
  expect(check()).toBe(true);
}

let restore: (() => void)[];
beforeEach(() => {
  localStorage.clear();
  idb = new IDBFactory();
  open = [];
  restore = [];
  quiet = (["warn", "error"] as const).map((k) => spyOn(console, k).mockImplementation(() => {}));
});
afterEach(() => {
  for (const r of restore) r();
  for (const s of quiet) s.mockRestore();
  for (const d of open) d.close();
});

describe("migration from localStorage", () => {
  it("fresh: empty, then saves survive a restart, in order", async () => {
    const a = await tab();
    expect(a.db.mode).toBe("db");
    for (const id of ["b", "a", "c"]) a.solves.add(solve(id));
    a.attempts.add(attempt("x"));
    expect(await a.db.settled()).toBe(true);
    expect(journal()).toEqual([]);
    expect(localStorage.getItem(OLD)).toBeNull();
    const b = await tab();
    expect(b.ids()).toEqual(["b", "a", "c"]);
    expect(b.solves.get("a")).toEqual(solve("a"));
    expect(b.attempts.all()).toEqual([attempt("x")]);
  });

  it("old data: copied in its order (undated and out-of-order ones too), the old copy untouched", async () => {
    const list = [solve("u1", { endedAt: 900 }), solve("d1", { endedAt: T + 5 }), solve("u2", { endedAt: 800 }), solve("d0", { endedAt: T }), solve("d2", { endedAt: T + 9 })];
    // one in the full shape of the first builds
    oldSet([list[0], ...list.slice(1).map((s) => encodeSolve(s as unknown as Raw))]);
    localStorage.setItem("nact_trainer_attempts", JSON.stringify([attempt("x"), attempt("y")]));
    const before = [localStorage.getItem(OLD), localStorage.getItem("nact_trainer_attempts")];
    const a = await tab();
    expect(a.solves.all()).toEqual(list);
    expect(a.attempts.all()).toEqual([attempt("x"), attempt("y")]);
    expect([localStorage.getItem(OLD), localStorage.getItem("nact_trainer_attempts")]).toEqual(before);
    expect(a.db.problem()).toBeNull();
    a.solves.add(solve("new"));
    await a.db.settled();
    expect((await tab()).ids()).toEqual(["u1", "d1", "u2", "d0", "d2", "new"]);
    expect(localStorage.getItem(OLD)).toBe(before[0]);
  });

  it("interrupted while copying: the app runs on the old key, the next start copies everything", async () => {
    oldSet(["a", "b", "c"].map((id) => encodeSolve(solve(id) as unknown as Raw)));
    const undo = failPut((_, v) => v.id === "c");
    const a = await tab();
    undo();
    expect(a.db.mode).toBe("local");
    expect(a.ids()).toEqual(["a", "b", "c"]);
    a.solves.add(solve("d", { endedAt: T + 1 }));
    expect(oldList()).toHaveLength(4);
    const b = await tab();
    expect(b.db.mode).toBe("db");
    expect(b.ids()).toEqual(["a", "b", "c", "d"]);
  });

  it("interrupted between the copy and its note: run again, nothing twice", async () => {
    oldSet(["a", "b"].map((id) => solve(id)));
    const undo = failPut((store) => store === "meta");
    expect((await tab()).db.mode).toBe("local");
    undo();
    const b = await tab();
    expect(b.db.mode).toBe("db");
    expect(b.ids()).toEqual(["a", "b"]);
  });

  it("a copy that reads back different is not trusted", async () => {
    oldSet([solve("a")]);
    const real = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, v: { json?: string }, k?: unknown) {
      return real.call(this, v.json ? { ...v, json: "{}" } : v, k as never);
    } as typeof real;
    restore.push(() => (IDBObjectStore.prototype.put = real));
    const a = await tab();
    expect(a.db.mode).toBe("local");
    expect(a.solves.all()).toEqual([solve("a")]);
    expect(localStorage.getItem(MOVED_FLAG)).toBe("0");
    // and does not stay: the next start copies it again
    IDBObjectStore.prototype.put = real;
    expect((await tab()).solves.all()).toEqual([solve("a")]);
  });

  it("run again: nothing changes, deleted solves stay deleted", async () => {
    oldSet(["a", "b", "c"].map((id) => solve(id)));
    const a = await tab();
    a.solves.delete(["b"]);
    await a.db.settled();
    expect((await tab()).ids()).toEqual(["a", "c"]);
    expect((await tab()).ids()).toEqual(["a", "c"]);
    expect(oldList()).toHaveLength(3);
  });

  it("an older build ran afterwards: its solves are merged by id, at their time; deletions here hold; its deletions don't count", async () => {
    oldSet([solve("a", { endedAt: T }), solve("b", { endedAt: T + 1 })]);
    const a = await tab();
    a.solves.delete(["b"]);
    a.solves.add(solve("c", { endedAt: T + 2 }));
    await a.db.settled();
    // the older build: still has b, never saw c; adds d, drops a
    oldBuildSaves(solve("d", { endedAt: T + 3 }));
    oldSet(oldList().filter((s) => s.id !== "a"));
    const b = await tab();
    expect(new Set(b.ids())).toEqual(new Set(["a", "c", "d"]));
    expect(b.ids().indexOf("a")).toBe(0);
    b.solves.delete(["d"]);
    await b.db.settled();
    oldBuildSaves(solve("e", { endedAt: Date.now() + 1000 }));
    const c = await tab();
    expect(c.ids().at(-1)).toBe("e");
    expect(c.ids()).not.toContain("d");
  });

  it("one damaged record: the others are kept, it is put aside, and said once", async () => {
    oldSet([solve("a"), { id: "bad", scramble: "R" }, null, solve("c")]);
    const a = await tab();
    expect(a.ids()).toEqual(["a", "c"]);
    expect(a.db.problem()?.kind).toBe("damaged");
    expect(a.db.problem()?.text).toContain("2 old records");
    expect((await tab()).db.problem()).toBeNull();
    oldBuildSaves(solve("d"));
    const b = await tab();
    expect(b.db.problem()).toBeNull();
    expect(new Set(b.ids())).toEqual(new Set(["a", "c", "d"]));
  });

  it("an old key that is no JSON at all: the app starts, nothing is written over", async () => {
    localStorage.setItem(OLD, '[{"id":"a"');
    const a = await tab();
    expect(a.db.mode).toBe("db");
    expect(a.db.problem()?.kind).toBe("damaged");
    expect(localStorage.getItem(OLD)).toBe('[{"id":"a"');
  });

  it("clear deletes everything here, also the old copy, and nothing comes back", async () => {
    oldSet([solve("a"), solve("b")]);
    const a = await tab();
    a.attempts.add(attempt("x"));
    await a.solves.clear();
    expect(a.ids()).toEqual([]);
    expect(localStorage.getItem(OLD)).toBeNull();
    oldBuildSaves(solve("a"));
    const b = await tab();
    expect(b.ids()).toEqual([]);
    expect(b.attempts.all()).toHaveLength(1);
  });
});

describe("journal", () => {
  it("a solve, an edit and a deletion made just before the tab closed are there on the next start", async () => {
    const a = await tab();
    a.solves.add(solve("a"));
    a.solves.add(solve("b"));
    await a.db.settled();
    // The database never gets the rest: the tab dies first.
    const undo = failPut(() => true);
    a.solves.patch([{ id: "a", set: { isDNF: true, cube: undefined } }]);
    a.solves.delete(["b"]);
    a.solves.add(solve("c"));
    a.solves.patch([{ id: "c", set: { sessionId: "s2" } }]);
    expect(journal()).toHaveLength(4); // synchronously
    a.db.close();
    undo();
    const b = await tab();
    expect(b.ids()).toEqual(["a", "c"]);
    expect(b.solves.get("a")!.isDNF).toBe(true);
    expect(b.solves.get("c")!.sessionId).toBe("s2");
    expect(journal()).toEqual([]);
  });

  it("applied twice it changes nothing: stored already, edited or deleted since", async () => {
    const a = await tab();
    const undo = failPut(() => true);
    a.solves.add(solve("a"));
    a.solves.add(solve("b"));
    a.solves.patch([{ id: "a", set: { sessionId: "early" } }]);
    const kept = journal().map((k) => [k, localStorage.getItem(k)!] as const);
    undo();
    a.db.retry();
    await until(() => journal().length === 0);
    await new Promise((r) => setTimeout(r, 5));
    a.solves.patch([{ id: "a", set: { sessionId: "late" } }]);
    a.solves.delete(["b"]);
    await a.db.settled();
    for (const [k, v] of kept) localStorage.setItem(k, v);
    const b = await tab();
    expect(b.ids()).toEqual(["a"]);
    expect(b.solves.get("a")!.sessionId).toBe("late");
  });

  it("a journal that can't be applied at start is shown all the same, and kept", async () => {
    const a = await tab();
    const undo = failPut(() => true);
    a.solves.add(solve("a"));
    a.db.close();
    const b = await tab();
    expect(b.db.mode).toBe("db");
    expect(b.ids()).toEqual(["a"]);
    await until(() => b.db.problem()?.kind === "write");
    expect(journal()).toHaveLength(1);
    undo();
    b.db.retry();
    await until(() => b.db.problem() === null);
    expect(journal()).toEqual([]);
    expect((await tab()).ids()).toEqual(["a"]);
  });
});

describe("two tabs", () => {
  it("both save: neither loses a record, and each sees the other's", async () => {
    const a = await tab();
    const b = await tab();
    for (let i = 0; i < 5; i++) {
      a.solves.add(solve(`a${i}`));
      b.solves.add(solve(`b${i}`));
    }
    await Promise.all([a.db.settled(), b.db.settled()]);
    await until(() => a.ids().length === 10 && b.ids().length === 10);
    expect(a.ids()).toEqual(b.ids());
    expect((await tab()).ids()).toHaveLength(10);
  });

  it("edits of different fields are both kept; a record deleted in one tab is not brought back by an edit in the other", async () => {
    const a = await tab();
    a.solves.add(solve("x"));
    a.solves.add(solve("y"));
    await a.db.settled();
    const b = await tab();
    a.solves.patch([{ id: "x", set: { sessionId: "s2" } }]);
    b.solves.patch([{ id: "x", set: { isDNF: true } }]);
    a.solves.delete(["y"]);
    b.solves.patch([{ id: "y", set: { isDNF: true } }]);
    await Promise.all([a.db.settled(), b.db.settled()]);
    await until(() => b.ids().length === 1 && a.solves.get("x")!.isDNF && b.solves.get("x")!.sessionId === "s2");
    expect((await tab()).solves.all()).toEqual([solve("x", { sessionId: "s2", isDNF: true })]);
  });

  it("both migrate at once: every solve once", async () => {
    oldSet(Array.from({ length: 50 }, (_, i) => solve(`s${i}`, { endedAt: T + i })));
    const [a, b] = await Promise.all([tab(), tab()]);
    expect(a.ids()).toHaveLength(50);
    expect(b.ids()).toEqual(a.ids());
  });
});

describe("when storage fails", () => {
  it("IndexedDB full: saving never throws, the user is told, and it is stored once there is room", async () => {
    const a = await tab();
    a.solves.add(solve("a"));
    await a.db.settled();
    const undo = failPut(() => true);
    a.solves.add(solve("b"));
    a.attempts.add(attempt("x"));
    expect(await a.db.settled()).toBe(false);
    expect(a.ids()).toEqual(["a", "b"]);
    expect(a.db.problem()).toMatchObject({ kind: "write" });
    expect(a.db.problem()!.text).toContain("2 new solves or attempts");
    undo();
    a.solves.add(solve("c"));
    expect(await a.db.settled()).toBe(true);
    expect(a.db.problem()).toBeNull();
    const b = await tab();
    expect(b.ids()).toEqual(["a", "b", "c"]);
    expect(b.attempts.all()).toHaveLength(1);
  });

  it("localStorage full (no journal): makes room from the cache, else the database alone has it", async () => {
    let asked = 0;
    const a = await tab({ makeRoom: () => (asked++, true) });
    restore.push(failSetItem((k) => k.startsWith("nact_journal_")));
    a.solves.add(solve("a"));
    expect(await a.db.settled()).toBe(true);
    expect(asked).toBe(1);
    expect(a.db.problem()).toBeNull();
    expect((await tab()).ids()).toEqual(["a"]);
  });

  it("no IndexedDB: works on localStorage as before, without a notice", async () => {
    oldSet([solve("a")]);
    const a = await tab(noIdb);
    a.solves.add(solve("b"));
    a.solves.delete(["a"]);
    a.attempts.add(attempt("x"));
    expect(a.ids()).toEqual(["b"]);
    expect(oldList().map((s) => s.id)).toEqual(["b"]);
    // as an older build reads them: full moves
    expect(JSON.parse(localStorage.getItem("nact_trainer_attempts")!)).toEqual([attempt("x")]);
    expect(a.db.problem()).toBeNull();
    expect(journal()).toEqual([]);
  });

  it("IndexedDB that never answers: the app starts all the same", async () => {
    oldSet([solve("a")]);
    const a = await tab({ indexedDB: () => ({ open: () => ({}) }) as unknown as globalThis.IDBFactory, startTimeoutMs: 20 });
    expect(a.db.mode).toBe("local");
    expect(a.ids()).toEqual(["a"]);
  });

  it("the moved history can't be opened once: said, and what is done meanwhile is joined later", async () => {
    oldSet([solve("a"), solve("b")]);
    const a = await tab();
    a.solves.add(solve("c"));
    await a.db.settled();
    const b = await tab(noIdb);
    expect(b.db.problem()?.kind).toBe("unavailable");
    expect(b.db.complete()).toBe(false);
    b.solves.add(solve("d", { endedAt: Date.now() + 1000 }));
    b.solves.delete(["a"]);
    b.solves.patch([{ id: "b", set: { isDNF: true } }]);
    const c = await tab();
    expect(c.db.problem()).toBeNull();
    expect(c.ids()).toEqual(["b", "c", "d"]);
    expect(c.solves.get("b")!.isDNF).toBe(true);
  });
});

describe("import and merge", () => {
  it("replace: the backup is the history; what it lacks is gone for good; a deleted solve in it is back", async () => {
    oldSet([solve("a"), solve("b")]);
    const a = await tab();
    a.solves.delete(["b"]);
    const other = await tab();
    await a.db.importRecords({ solves: [solve("b"), solve("z")] }, "replace");
    expect(a.ids()).toEqual(["b", "z"]);
    await until(() => other.ids().join() === "b,z");
    expect((await tab()).ids()).toEqual(["b", "z"]);
  });

  it("merge: added in the order of time, undated ones first, those here untouched", async () => {
    const a = await tab();
    await a.db.importRecords({ solves: [solve("u", { endedAt: 5 }), solve("m", { endedAt: T + 10 })], attempts: [attempt("x")] }, "replace");
    await a.db.importRecords({ solves: [solve("l", { endedAt: T + 20 }), solve("m", { timeMs: 1 }), solve("e", { endedAt: T }), solve("u2", { endedAt: 3 })], attempts: [attempt("y")] }, "merge");
    expect(a.ids()).toEqual(["u", "u2", "e", "m", "l"]);
    expect(a.solves.get("m")!.timeMs).toBe(1000);
    expect(a.attempts.all().map((x) => x.id)).toEqual(["x", "y"]);
  });

  it("too big: it rejects, and nothing has changed", async () => {
    const a = await tab();
    a.solves.add(solve("a"));
    await a.db.settled();
    const undo = failPut((_, v) => v.id === "z");
    expect(a.db.importRecords({ solves: [solve("y"), solve("z")] }, "replace")).rejects.toThrow();
    await new Promise((r) => setTimeout(r, 30));
    undo();
    expect(a.ids()).toEqual(["a"]);
    expect((await tab()).ids()).toEqual(["a"]);
  });
});

describe("found in review", () => {
  it("the copy was made but the start failed: what is deleted and edited meanwhile stays so", async () => {
    oldSet([solve("a"), solve("b"), solve("c")]);
    const undo = failPut((store) => store === "meta");
    const a = await tab();
    undo();
    expect(a.db.mode).toBe("local");
    a.solves.delete(["a"]);
    a.solves.patch([{ id: "b", set: { isDNF: true } }]);
    const b = await tab();
    expect(b.ids()).toEqual(["b", "c"]);
    expect(b.solves.get("b")!.isDNF).toBe(true);
  });

  it("IndexedDB answers only after the app gave up waiting: the same", async () => {
    oldSet([solve("a"), solve("b")]);
    const slow = { open: (...args: [string, number]) => {
      const req = {} as { result?: IDBDatabase; onupgradeneeded?: () => void; onsuccess?: () => void };
      setTimeout(() => {
        const real = (idb as unknown as globalThis.IDBFactory).open(...args);
        real.onupgradeneeded = () => ((req.result = real.result), req.onupgradeneeded?.());
        real.onsuccess = () => ((req.result = real.result), req.onsuccess?.());
      }, 40);
      return req;
    } };
    const a = await tab({ indexedDB: () => slow as unknown as globalThis.IDBFactory, startTimeoutMs: 10 });
    expect(a.db.mode).toBe("local");
    await new Promise((r) => setTimeout(r, 150)); // the copy goes on behind it
    a.solves.delete(["a"]);
    expect((await tab()).ids()).toEqual(["b"]);
  });

  it("two different records with one id: the second is put aside and said, not dropped silently", async () => {
    oldSet([solve("a"), solve("a"), solve("a", { timeMs: 7 })]);
    const a = await tab();
    expect(a.solves.all()).toEqual([solve("a")]);
    expect(a.db.problem()?.text).toContain("1 old record is");
    expect((await tab()).db.problem()).toBeNull();
  });

  it("a backup imported while the database can't be opened is there afterwards, also what was deleted before", async () => {
    const a = await tab();
    a.solves.add(solve("a"));
    a.solves.add(solve("b"));
    await a.solves.clear();
    const b = await tab(noIdb);
    await b.db.importRecords({ solves: [solve("a"), solve("b")] }, "replace");
    expect(b.ids()).toEqual(["a", "b"]);
    const c = await tab();
    expect(c.ids()).toEqual(["a", "b"]);
    c.solves.delete(["a"]);
    await c.db.settled();
    expect((await tab()).ids()).toEqual(["b"]);
  });

  it("a solve saved while an import runs: the import is visible once it resolves, and so is the solve", async () => {
    const a = await tab();
    a.solves.add(solve("old"));
    await a.db.settled();
    let added = false;
    const undo = failPut((_, v) => {
      if (v.id === "z" && !added) {
        added = true;
        a.solves.add(solve("new"));
      }
      return false;
    });
    await a.db.importRecords({ solves: [solve("z")] }, "replace");
    undo();
    expect(a.ids()).toEqual(["z", "new"]);
    await a.db.settled();
    expect((await tab()).ids()).toEqual(["z", "new"]);
  });

  it("the browser closed the connection unheard: the next solve is stored at once, without an alarm", async () => {
    const a = await tab();
    const dead = await (a.db as unknown as { opening: Promise<IDBDatabase> }).opening;
    dead.close();
    let alarms = 0;
    a.db.onProblem(() => alarms++);
    a.solves.add(solve("a"));
    expect(await a.db.settled()).toBe(true);
    expect(alarms).toBe(0);
  });

  it("a database that stops answering is said, not waited for in silence", async () => {
    let hang = false;
    const a = await tab({ slowWriteMs: 20, indexedDB: () => (hang ? { open: () => ({}) } : idb) as unknown as globalThis.IDBFactory });
    (await (a.db as unknown as { opening: Promise<IDBDatabase> }).opening).close();
    hang = true;
    a.solves.add(solve("a"));
    await until(() => a.db.problem()?.kind === "write");
    expect(journal()).toHaveLength(1);
  });

  it("the browser threw the database away: said, and the old copy is back", async () => {
    oldSet([solve("a")]);
    const a = await tab();
    a.solves.add(solve("b"));
    await a.db.settled();
    idb = new IDBFactory();
    const b = await tab();
    expect(b.ids()).toEqual(["a"]);
    expect(b.db.problem()?.kind).toBe("lost");
    expect((await tab()).db.problem()).toBeNull();
  });

  it("localStorage full: a new solve is on its way to the database at once, without waiting for an answer", async () => {
    const a = await tab();
    restore.push(failSetItem(() => true));
    let asked = 0;
    const real = IDBObjectStore.prototype.getKey;
    IDBObjectStore.prototype.getKey = function (this: IDBObjectStore, key: never) {
      asked++;
      return real.call(this, key);
    } as typeof real;
    restore.push(() => (IDBObjectStore.prototype.getKey = real));
    a.solves.add(solve("a"));
    expect(await a.db.settled()).toBe(true);
    expect(asked).toBe(0);
    expect((await tab()).ids()).toEqual(["a"]);
  });
});

describe("compact attempts", () => {
  it("drops what can be worked out, and gives it back exactly enough", () => {
    const stored = ATTEMPT_KIND.encode(attempt("x") as unknown as Raw);
    expect((stored.moves as Raw[])[1]).toEqual({ move: "U", relativeMs: 250.25 });
    expect(ATTEMPT_KIND.decode(JSON.parse(JSON.stringify(stored)))).toEqual(attempt("x"));
  });
  it("keeps moves that don't fit the pattern, and none", () => {
    for (const moves of [[], [{ move: "R", timestamp: 5, relativeMs: 0, phase: "setup" }], [{ move: "R", relativeMs: 0 }]]) {
      const a = attempt("x", { moves: moves as TrainerAttempt["moves"] });
      expect(ATTEMPT_KIND.decode(ATTEMPT_KIND.encode(a as unknown as Raw))).toEqual(a);
    }
  });
});
