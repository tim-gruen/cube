/**
 * The copy on GitHub, against a GitHub in memory (testing/fakeGithub) and real
 * databases (fake-indexeddb). A `Computer` has its own storage. Nearly every
 * test asks the same in the end: is every solve there, once, on each of them?
 */
import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import "../../testSetup";
import { IDBFactory } from "fake-indexeddb";
import { mergeSessions } from "../../logic/backupMerge";
import { FORMAT, folderName, parseLines, repoOf, tokenPage } from "../../logic/githubSync/files";
import { FakeGitHub } from "../../testing/fakeGithub";
import type { SolveRecord } from "../../types/solve";
import type { TrainerAttempt } from "../../types/trainer";
import { ATTEMPT_KIND, SOLVE_KIND } from "../dbKinds";
import { RecordDb, type RecordName, type RecordStore } from "../dbRecords";
import { GitHub, SyncError } from "./api";
import { type SyncResult, syncRun } from "./run";
import { SyncStore } from "./store";

const DAY = 86_400_000;
const T = Date.UTC(2026, 10, 2, 12);
const solve = (id: string, endedAt = T, over: Partial<SolveRecord> = {}): SolveRecord => ({
  id,
  sessionId: "s1",
  method: "CFOP",
  startMethod: "cube-move",
  stopMethod: "cube-solved",
  timerStartedAt: 5000,
  firstMoveAt: 5100,
  timeToFirstMoveMs: 100,
  endedAt,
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
const attempt = (id: string, endedAt = T): TrainerAttempt => ({
  id,
  endedAt,
  type: "cross",
  face: "D",
  targetLength: 3,
  scramble: "R U",
  timeMs: 900,
  moves: [{ move: "R", timestamp: 7000.25, relativeMs: 0, phase: "active" }],
  moveCount: 1,
  optimalLength: 1,
  overhead: 0,
  isDNF: false,
});

class Memory {
  private m = new Map<string, string>();
  getItem = (k: string) => this.m.get(k) ?? null;
  setItem = (k: string, v: string) => void this.m.set(k, String(v));
  removeItem = (k: string) => void this.m.delete(k);
  key = (i: number) => [...this.m.keys()][i] ?? null;
  clear = () => this.m.clear();
  get length() {
    return this.m.size;
  }
}
const realStorage = globalThis.localStorage;
const use = (s: unknown) => void ((globalThis as { localStorage: unknown }).localStorage = s);

let hub: FakeGitHub;
let made: Computer[];
class Computer {
  idb = new IDBFactory();
  storage = new Memory();
  settings: Record<string, string>;
  clock = T + 10 * DAY;
  db!: RecordDb;
  solves!: RecordStore<SolveRecord>;
  attempts!: RecordStore<TrainerAttempt>;
  extras: Record<string, unknown>[] = [];
  /** No room in localStorage. */
  full = false;
  constructor(
    readonly name: string,
    session = "s1"
  ) {
    this.settings = { nact_sessions: JSON.stringify([{ id: session, name: "Main" }]), nact_coach: JSON.stringify({ v: 1, goal: name, plans: [] }) };
    made.push(this);
  }
  /** The page is opened (again). */
  async start(): Promise<this> {
    use(this.storage);
    this.db?.close();
    this.db = new RecordDb({ indexedDB: () => this.idb as unknown as globalThis.IDBFactory });
    this.solves = this.db.store(SOLVE_KIND);
    this.attempts = this.db.store(ATTEMPT_KIND);
    await this.db.ready();
    expect(this.db.mode).toBe("db");
    return this;
  }
  async at(work: () => void | Promise<void>): Promise<void> {
    use(this.storage);
    await work();
    expect(await this.db.settled()).toBe(true);
  }
  add = (...list: SolveRecord[]) => this.at(() => list.forEach((s) => this.solves.add(s)));
  delete = (...ids: string[]) => this.at(() => this.solves.delete(ids));
  ids = () => this.solves.all().map((s) => s.id).sort();
  sessions = () => JSON.parse(this.settings.nact_sessions) as { id: string; name: string }[];
  async store<R>(work: (s: SyncStore) => Promise<R>): Promise<R> {
    const s = await SyncStore.open(this.idb as unknown as globalThis.IDBFactory);
    try {
      return await work(s);
    } finally {
      s.close();
    }
  }
  sync(over: { bring?: boolean; token?: string; repo?: string } = {}): Promise<SyncResult> {
    const told = new Map<RecordName, string[]>();
    return this.store((store) =>
      syncRun(
        new GitHub(over.repo ?? hub.repo, over.token ?? hub.token, hub.fetch),
        store,
        { device: { id: this.name.toLowerCase(), name: this.name }, settings: this.settings, app: "test", bring: over.bring ?? true },
        {
          sessions: async (list) => {
            if (this.full) throw new DOMException("full", "QuotaExceededError");
            const r = mergeSessions(this.sessions(), list);
            this.settings.nact_sessions = JSON.stringify(r.sessions);
            return Object.fromEntries(r.map);
          },
          extras: async (d) => void this.extras.push(d),
          free: async () => undefined,
          changed: (s, ids) => void told.set(s, [...(told.get(s) ?? []), ...ids]),
          wait: async () => undefined,
          now: () => this.clock,
        }
      )
    ).finally(async () => {
      use(this.storage);
      await this.db.learnt(told);
    });
  }
}
/** Solves on GitHub, in all folders: how often each is there. */
const saved = (kind = "solves"): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [path, text] of hub.files()) if (path.includes(`/${kind}/`)) for (const r of parseLines(text)) out[r.id as string] = (out[r.id as string] ?? 0) + 1;
  return out;
};
const lines = (path: string) => parseLines(hub.files().get(path) ?? "").map((r) => r.id);
const dead = (): never => {
  throw new TypeError("Failed to fetch");
};

let quiet: ReturnType<typeof spyOn>[];
beforeEach(() => {
  hub = new FakeGitHub();
  made = [];
  quiet = [spyOn(console, "warn").mockImplementation(() => undefined), spyOn(console, "error").mockImplementation(() => undefined)];
});
afterEach(() => {
  for (const c of made) c.db?.close();
  for (const q of quiet) q.mockRestore();
  use(realStorage);
});
const two = async () => [await new Computer("Mac").start(), await new Computer("Win", "w1").start()] as const;

describe("saving", () => {
  it("everything is there as files a person can read, a day each", async () => {
    const mac = await new Computer("Mac").start();
    await mac.add(solve("a"), solve("b"), solve("c", T + DAY));
    await mac.at(() => mac.attempts.add(attempt("t")));
    await mac.store((s) => s.addTracks([{ id: "a", track: "xyz" }, { id: "nobody", track: "q" }]));
    const r = await mac.sync();
    expect([r.sent, r.solves, r.tries]).toEqual([true, 3, 1]);
    expect([...hub.files().keys()].sort()).toEqual([
      "README.md",
      "devices/mac/solves/2026-11-02.jsonl",
      "devices/mac/solves/2026-11-03.jsonl",
      "devices/mac/state.json",
      "devices/mac/tracks/2026-11-02.jsonl",
      "devices/mac/tries/2026-11-02.jsonl",
    ]);
    const state = JSON.parse(hub.files().get("devices/mac/state.json")!);
    expect([state.v, state.device.name, state.solves, state.data.nact_coach.goal]).toEqual([FORMAT, "Mac", 3, "Mac"]);
    expect(lines("devices/mac/tracks/2026-11-02.jsonl")).toEqual(["a"]);
    expect(hub.history().at(-1)!.message).toBe("Mac: 3 solves, 1 try");
  });

  it("nothing new: no commit, however late it is; one solve: its day and the state", async () => {
    const mac = await new Computer("Mac").start();
    await mac.add(solve("a"), solve("b", T + DAY));
    await mac.sync();
    const n = hub.history().length;
    mac.clock += DAY;
    expect((await mac.sync()).sent).toBe(false);
    expect(hub.history().length).toBe(n);
    await mac.add(solve("c", T + DAY + 1));
    hub.log = [];
    await mac.sync();
    const sent = hub.log.find((r) => r.path === "/git/trees" && r.method === "POST")!.body.tree as { path: string }[];
    expect(sent.map((x) => x.path)).toEqual(["devices/mac/solves/2026-11-03.jsonl", "devices/mac/state.json"]);
    expect(hub.history().length).toBe(n + 1);
  });

  it("a big first save goes in several commits, state.json with the last; broken off in between it goes on", async () => {
    const [mac, win] = await two();
    await mac.add(...Array.from({ length: 200 }, (_, i) => solve(`d${i}`, T + i * DAY)));
    let left = 2;
    hub.before = (r) => (r.method === "PATCH" && --left === 0 ? dead() : undefined);
    const err = (await mac.sync().catch((e) => e)) as SyncError;
    expect(err.trouble).toBe("offline");
    expect(Object.keys(saved()).length).toBe(80);
    expect(hub.files().has("devices/mac/state.json")).toBe(false);
    hub.before = () => undefined;
    await win.sync();
    expect(win.ids()).toEqual([]); // half of it is nothing yet
    await mac.sync();
    expect(Object.keys(saved()).length).toBe(200);
    await win.sync();
    expect(win.ids()).toEqual(mac.ids());
  });

  it("the answer to the last call is lost: saved once, and known the next time", async () => {
    const mac = await new Computer("Mac").start();
    await mac.add(solve("a"));
    let once = true;
    hub.after = (r) => {
      if (r.method !== "PATCH" || !once) return undefined;
      once = false;
      return dead();
    };
    await expect(mac.sync()).rejects.toThrow("offline");
    const n = hub.history().length;
    await mac.sync();
    expect(saved()).toEqual({ a: 1 });
    // state.json alone may be written again
    expect(hub.history().length).toBeLessThanOrEqual(n + 1);
    expect((await mac.sync()).sent).toBe(false);
  });

  it("breaks off at any call, before it or after it, on both computers: nothing is lost or doubled", async () => {
    let broke = 0;
    for (let k = 1; k <= 18; k++) {
      hub = new FakeGitHub();
      const [mac, win] = await two();
      await mac.add(solve("m1"), solve("m2", T + DAY));
      await win.add(solve("w1", T + 5, { sessionId: "w1" }));
      await mac.sync();
      await mac.delete("m1");
      await mac.add(solve("m3", T + DAY + 1));
      for (const when of ["before", "after"] as const)
        for (const c of [win, mac]) {
          let n = 0;
          hub[when] = () => (++n === k ? dead() : undefined);
          await c.sync().catch(() => broke++);
          hub[when] = () => undefined;
        }
      for (const c of [mac, win, mac, win]) {
        await c.start();
        await c.sync();
      }
      expect([mac.ids(), win.ids(), saved()]).toEqual([["m2", "m3", "w1"], ["m2", "m3", "w1"], { m2: 1, m3: 1, w1: 1 }]);
    }
    expect(broke).toBeGreaterThan(25);
  }, 60_000);
});

describe("two computers", () => {
  it("each gets the other's solves and tries, once, and does not send them again", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m"));
    await mac.at(() => mac.attempts.add(attempt("mt")));
    await win.add(solve("w", T + 1, { sessionId: "w1" }));
    await win.store((s) => s.addTracks([{ id: "w", track: "held" }]));
    await mac.sync();
    const r = await win.sync();
    expect(r.others).toEqual([{ name: "Mac", solves: 1, tries: 1, deleted: 0 }]);
    const back = await mac.sync();
    expect(back.others).toEqual([{ name: "Win", solves: 1, tries: 0, deleted: 0 }]);
    expect([back.tracksIn, back.computers]).toEqual([1, ["Win"]]);
    expect([mac.ids(), win.ids()]).toEqual([["m", "w"], ["m", "w"]]);
    // "Main" there is "Main" here
    expect(mac.solves.all().map((s) => s.sessionId)).toEqual(["s1", "s1"]);
    expect(win.solves.all().map((s) => s.sessionId)).toEqual(["w1", "w1"]);
    expect([win.solves.isFromElsewhere("m"), win.solves.isFromElsewhere("w"), win.attempts.isFromElsewhere("mt")]).toEqual([true, false, true]);
    expect([saved(), saved("tries")]).toEqual([{ m: 1, w: 1 }, { mt: 1 }]);
    const n = hub.history().length;
    for (const c of [mac, win, mac, win]) expect((await c.sync()).sent).toBe(false);
    expect(hub.history().length).toBe(n);
    await win.start();
    expect(win.ids()).toEqual(["m", "w"]);
    expect(win.solves.isFromElsewhere("m")).toBe(true);
  });

  it("a session that is not here comes along; the solves of a lost one go to Main", async () => {
    const [mac, win] = await two();
    mac.settings.nact_sessions = JSON.stringify([{ id: "s1", name: "Main" }, { id: "oh", name: "One hand" }, { id: "unused", name: "Unused" }]);
    await mac.add(solve("a", T, { sessionId: "oh" }), solve("b", T + 1, { sessionId: "gone" }));
    await mac.sync();
    await win.sync();
    expect(win.sessions().map((s) => s.name)).toEqual(["Main", "One hand"]);
    expect(win.solves.all().map((s) => s.sessionId)).toEqual(["oh", "w1"]);
  });

  it("deleted on one: gone on both, whoever made it, and it does not come back", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m1"), solve("m2"));
    await win.add(solve("w1"), solve("w2"));
    for (const c of [mac, win, mac]) await c.sync();
    await mac.delete("m1", "w1");
    for (const c of [mac, win, mac, win]) await c.sync();
    expect([mac.ids(), win.ids(), saved()]).toEqual([["m2", "w2"], ["m2", "w2"], { m2: 1, w2: 1 }]);
  });

  it("a whole history cleared on one: the other keeps it, and saves it from now on", async () => {
    const [mac, win] = await two();
    const many = Array.from({ length: 40 }, (_, i) => `m${String(i).padStart(2, "0")}`);
    await mac.add(...many.map((id, i) => solve(id, T + i)));
    for (const c of [mac, win]) await c.sync();
    await mac.at(() => mac.solves.clear());
    for (const c of [mac, win, mac, win]) await c.sync();
    expect([mac.ids(), win.ids()]).toEqual([[], many]);
    expect(Object.keys(saved()).sort()).toEqual(many);
  });

  it("a restored old backup takes nothing from the other computer, and a solve in it is back", async () => {
    const [mac, win] = await two();
    const old = [solve("a", T), solve("b", T + 1)];
    await mac.add(...old, solve("c", T + 2));
    for (const c of [mac, win]) await c.sync();
    await win.delete("a");
    for (const c of [win, mac]) await c.sync();
    expect(mac.ids()).toEqual(["b", "c"]);
    await Bun.sleep(3);
    await mac.at(() => mac.db.importRecords({ solves: old }, "replace"));
    for (const c of [mac, win, mac, win]) await c.sync();
    expect(mac.ids()).toEqual(["a", "b"]);
    expect(win.ids()).toEqual(["b", "c"]);
    expect(Object.keys(saved()).sort()).toEqual(["a", "b", "c"]); // nothing is lost for good
  });

  it("the same backup restored on both before: one of each solve, and deleting works", async () => {
    const [mac, win] = await two();
    for (const c of [mac, win]) await c.at(() => c.db.importRecords({ solves: [solve("x"), solve("y")] }, "replace"));
    for (const c of [mac, win, mac]) await c.sync();
    expect([mac.ids(), win.ids()]).toEqual([["x", "y"], ["x", "y"]]);
    await Bun.sleep(3);
    await win.delete("x");
    for (const c of [win, mac, win]) await c.sync();
    expect([mac.ids(), win.ids()]).toEqual([["y"], ["y"]]);
  });

  it("clocks that are years wrong: every solve once, and a deletion holds", async () => {
    const [mac, win] = await two();
    win.clock = Date.UTC(2009, 0, 1);
    await mac.add(solve("m", T));
    await win.add(solve("early", 5000), solve("late", T + 4000 * DAY), solve("mad", 9e15));
    for (const c of [win, mac, win, mac]) await c.sync();
    expect(mac.ids()).toEqual(["early", "late", "m", "mad"]);
    expect(win.ids()).toEqual(mac.ids());
    await win.delete("m", "early");
    for (const c of [win, mac, win]) await c.sync();
    expect([mac.ids(), win.ids()]).toEqual([["late", "mad"], ["late", "mad"]]);
    expect((await mac.sync()).sent).toBe(false);
  });

  it("both save at the same time: both are in", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m"));
    await win.add(solve("w"));
    let once = true;
    hub.before = async (r) => {
      if (r.method === "PATCH" && once) {
        once = false;
        await win.sync({ bring: false });
      }
      return undefined;
    };
    await mac.sync();
    expect(saved()).toEqual({ m: 1, w: 1 });
    await Promise.all([mac.sync(), win.sync()]);
    expect([mac.ids(), win.ids()]).toEqual([["m", "w"], ["m", "w"]]);
  });

  it("somebody is quicker every time: given up after some tries, nothing broken", async () => {
    const mac = await new Computer("Mac").start();
    await mac.add(solve("m"));
    let n = 0;
    hub.before = async (r) => {
      if (r.method === "PATCH") await hub.put("note.md", `${n++}`);
      return undefined;
    };
    await expect(mac.sync()).rejects.toThrow("conflict");
    expect(n).toBe(6);
    hub.before = () => undefined;
    await mac.sync();
    expect([saved(), hub.files().get("note.md")]).toEqual([{ m: 1 }, "5"]);
  });

  it("not brought in, if not wanted", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m"));
    await mac.sync();
    await win.sync({ bring: false });
    expect(win.ids()).toEqual([]);
    expect(saved()).toEqual({ m: 1 });
  });

  it("an edit of a solve from there is kept here, and there is one of it on each", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m"));
    for (const c of [mac, win]) await c.sync();
    await win.at(() => win.solves.patch([{ id: "m", set: { excluded: true } }]));
    for (const c of [win, mac, win]) await c.sync();
    expect(win.solves.get("m")!.excluded).toBe(true);
    expect([mac.ids(), win.ids(), saved()]).toEqual([["m"], ["m"], { m: 2 }]);
  });

  it("two computers under one name (a copied profile) end up with everything", async () => {
    const mac = await new Computer("Mac").start();
    const twin = await new Computer("Mac").start();
    await mac.add(solve("a"));
    await twin.add(solve("b", T + 1));
    for (const c of [mac, twin, mac, twin]) await c.sync();
    expect([mac.ids(), twin.ids(), saved()]).toEqual([["a", "b"], ["a", "b"], { a: 1, b: 1 }]);
  });
});

describe("what the other side may look like", () => {
  it("a newer version of the site there: left alone, said, and read once this one is newer too", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m"));
    await mac.sync();
    const state = hub.files().get("devices/mac/state.json")!;
    await hub.put("devices/mac/state.json", state.replace(`"v": ${FORMAT}`, `"v": ${FORMAT + 1}`));
    const r = await win.sync();
    expect([r.newer, win.ids()]).toEqual(["Mac", []]);
    // said every time, not only once
    expect((await win.sync()).newer).toBe("Mac");
    await hub.put("devices/mac/state.json", state);
    await win.sync();
    expect(win.ids()).toEqual(["m"]);
  });

  it("half a file, damaged lines, foreign files, a folder without a state", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m1"), solve("m2", T + 1));
    await mac.sync();
    const path = "devices/mac/solves/2026-11-02.jsonl";
    const whole = hub.files().get(path)!;
    const [first, second] = whole.trim().split("\n");
    await hub.put(path, `${first}\n${second.slice(0, 40)}\n{"id":"noSolve"}\nnull\n[]\n`);
    await hub.put("devices/stranger/solves/2026-11-02.jsonl", '{"id":"x"}\n');
    await hub.put("devices/mac/solves/notes.txt", "hello");
    await win.sync();
    expect(win.ids()).toEqual(["m1"]);
    await mac.sync(); // puts its own folder right
    await win.sync();
    expect(win.ids()).toEqual(["m1", "m2"]);
    expect(hub.files().get(path)).toBe(whole);
    expect(hub.files().has("devices/stranger/solves/2026-11-02.jsonl")).toBe(true);
  });

  it("the browser has lost this computer's data: taken back from its own folder", async () => {
    const mac = await new Computer("Mac").start();
    await mac.add(solve("a"), solve("b", T + DAY));
    await mac.store((s) => s.addTracks([{ id: "a", track: "held" }]));
    await mac.sync();
    mac.idb = new IDBFactory();
    mac.storage = new Memory();
    await mac.start();
    await mac.add(solve("c", T + 2 * DAY));
    const r = await mac.sync();
    expect(r.tookBack).toBe(2);
    expect([mac.ids(), saved()]).toEqual([["a", "b", "c"], { a: 1, b: 1, c: 1 }]);
    expect(mac.solves.isFromElsewhere("a")).toBe(false);
    expect(await mac.store((s) => s.tracks())).toEqual({ a: "held" });
  });

  it("the other computer's folder deleted by hand: its solves stay here and are saved by this one", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m"));
    for (const c of [mac, win]) await c.sync();
    for (const p of [...hub.files().keys()]) if (p.startsWith("devices/mac/")) await hub.put(p, null);
    await win.sync();
    expect([win.ids(), lines("devices/win/solves/2026-11-02.jsonl")]).toEqual([["m"], ["m"]]);
  });

  it("two tabs of one computer at once, without a lock: nothing doubled", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m"), solve("m2", T + DAY));
    await win.add(solve("w"));
    await win.sync();
    await Promise.all([mac.sync(), mac.sync()]);
    await mac.delete("w");
    await Promise.all([mac.sync(), win.sync(), mac.sync()]);
    for (const c of [win, mac, win]) await c.sync();
    expect([mac.ids(), win.ids(), saved()]).toEqual([["m", "m2"], ["m", "m2"], { m: 1, m2: 1 }]);
  });

  it("another repository: everything goes there", async () => {
    const mac = await new Computer("Mac").start();
    await mac.add(solve("a"));
    await mac.sync();
    hub = new FakeGitHub("someone/second");
    hub.id = 78;
    await mac.sync();
    expect(saved()).toEqual({ a: 1 });
  });
});

describe("in plain words", () => {
  const trouble = (c: Computer, over = {}) => c.sync(over).then(() => null, (e: SyncError) => e.trouble);

  it("says what is wrong, sends nothing, and never names the token", async () => {
    const mac = await new Computer("Mac").start();
    await mac.add(solve("a"));
    expect(await trouble(mac, { token: "github_pat_old" })).toBe("token");
    expect(await trouble(mac, { token: "smart “quotes”" })).toBe("token");
    expect(await trouble(mac, { repo: "someone/else" })).toBe("repo");
    hub.private = false;
    hub.log = [];
    expect(await trouble(mac)).toBe("public");
    expect(hub.log.map((r) => r.method)).toEqual(["GET"]);
    hub.private = true;
    hub.canWrite = false;
    expect(await trouble(mac)).toBe("write");
    await expect(new GitHub(hub.repo, hub.token, hub.fetch).tryToWrite()).rejects.toThrow("write");
    hub.canWrite = true;
    const answers = [
      [() => new Response("", { status: 403, headers: { "x-ratelimit-remaining": "0" } }), "busy"],
      [() => new Response("", { status: 502 }), "busy"],
      [() => new Response("<html>"), "offline"],
    ] as const;
    for (const [answer, says] of answers) {
      hub.before = answer;
      expect(await trouble(mac)).toBe(says);
    }
    hub.before = () => {
      throw new TypeError(`Failed to fetch with ${hub.token}`);
    };
    const err = (await mac.sync().catch((e) => e)) as Error;
    expect(`${err.message} ${err.stack} ${JSON.stringify(err)} ${String(err.cause)}`).not.toContain(hub.token);
    hub.before = () => undefined;
    await mac.sync();
    expect([...hub.files().values(), ...hub.history().map((c) => c.message)].join("")).not.toContain(hub.token);
    expect(JSON.stringify(await mac.store((s) => s.note("known")))).not.toContain(hub.token);
  });

  it("never makes the history's database itself: an empty one would look like a lost history", async () => {
    await expect(SyncStore.open(new IDBFactory() as unknown as globalThis.IDBFactory)).rejects.toBeDefined();
  });

  it("names", () => {
    expect(["me/data", " https://github.com/me/my.data.git ", "github.com/me/data/"].map(repoOf)).toEqual(["me/data", "me/my.data", "me/data"]);
    expect(["data", "me/..", "me/a/b", "a b/c"].map(repoOf)).toEqual([null, null, null, null]);
    expect(folderName("Mac, Chrome", "1a2b")).toBe("mac-chrome-1a2b");
    const q = new URL(tokenPage("me/data")).searchParams;
    expect([q.get("target_name"), q.get("contents"), q.get("expires_in")]).toEqual(["me", "write", "366"]);
  });
});

/** What a review with distrust found (27 December 2026): each of these lost or hid a solve, or stopped the saving. */
describe("attacks", () => {
  it("solves the other computer cleared for itself stay saved, also after a backup was restored here", async () => {
    const [mac, win] = await two();
    const ids = Array.from({ length: 30 }, (_, i) => `w${String(i).padStart(2, "0")}`);
    await win.add(...ids.map((id, i) => solve(id, T + i)));
    for (const c of [win, mac]) await c.sync();
    await win.at(() => win.solves.clear());
    for (const c of [win, mac]) await c.sync();
    expect(Object.keys(saved())).toHaveLength(30);
    await mac.at(() => mac.db.importRecords({ solves: mac.solves.portable() }, "replace"));
    for (const c of [mac, win, mac]) await c.sync();
    expect(mac.ids()).toEqual(ids);
    expect(Object.keys(saved()).sort()).toEqual(ids);
  });

  it("a small history cleared here is about this browser too", async () => {
    const [mac, win] = await two();
    await mac.add(solve("a"), solve("b", T + 1));
    for (const c of [mac, win]) await c.sync();
    await mac.at(() => mac.solves.clear());
    for (const c of [mac, win, mac]) await c.sync();
    expect([mac.ids(), win.ids(), Object.keys(saved())]).toEqual([[], ["a", "b"], ["a", "b"]]);
  });

  it("solves replaced before this computer was ever connected are not deleted on the other", async () => {
    const [mac, win] = await two();
    const all = Array.from({ length: 10 }, (_, i) => solve(`s${i}`, T + i));
    for (const c of [mac, win]) await c.at(() => c.db.importRecords({ solves: all }, "merge"));
    // what an older build noted when a backup with seven of them was restored: plain times, all the same
    await mac.delete("s7", "s8", "s9");
    for (const c of [mac, win, mac]) await c.sync();
    expect(win.ids()).toHaveLength(10);
    // from now on it goes across as always
    await mac.delete("s0", "s1");
    for (const c of [mac, win]) await c.sync();
    expect(win.ids()).toHaveLength(8);
  });

  it("a solve brought back from a file stays, though the clock of the computer that deleted it is ahead", async () => {
    const [mac, win] = await two();
    await mac.add(solve("a"), solve("b", T + 1), solve("c", T + 2));
    for (const c of [mac, win]) await c.sync();
    const now = Date.now;
    Date.now = () => now() + 3 * DAY;
    try {
      await mac.delete("a");
    } finally {
      Date.now = now;
    }
    for (const c of [mac, win]) await c.sync();
    expect(win.ids()).toEqual(["b", "c"]);
    await win.at(() => win.db.importRecords({ solves: [solve("a")] }, "merge"));
    await mac.delete("b"); // its list changes, and is read again
    for (const c of [mac, win, mac, win]) await c.sync();
    expect([win.ids(), Object.keys(saved()).sort()]).toEqual([["a", "c"], ["a", "c"]]);
  });

  it("the history alone was lost, the notes are still there: the other computer's solves come again", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m"));
    await win.add(solve("w", T + 1));
    for (const c of [mac, win, mac]) await c.sync();
    mac.db.close();
    await new Promise((ok) => (mac.idb.deleteDatabase("nact_records").onsuccess = ok));
    await mac.start();
    await mac.sync();
    expect(mac.ids()).toEqual(["m", "w"]);
  });

  it("the browser's storage is full: nothing can be brought in, but what is here is saved", async () => {
    const [mac, win] = await two();
    await win.add(solve("w"));
    await win.sync();
    await mac.add(solve("m"));
    mac.full = true;
    const r = await mac.sync();
    expect([r.notIn, r.sent]).toEqual([true, true]);
    expect(saved()).toEqual({ m: 1, w: 1 });
    mac.full = false;
    await mac.sync();
    expect(mac.ids()).toEqual(["m", "w"]);
  });

  it("a file of the other computer that lost lines: what is here of it is saved here", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m1"), solve("m2", T + 1), solve("m3", T + DAY));
    for (const c of [mac, win]) await c.sync();
    const path = "devices/mac/solves/2026-11-02.jsonl";
    await hub.put(path, hub.files().get(path)!.split("\n")[0].concat("\n"));
    await hub.put("devices/mac/solves/2026-11-03.jsonl", null);
    await win.sync();
    expect([win.ids(), saved()]).toEqual([["m1", "m2", "m3"], { m1: 1, m2: 1, m3: 1 }]);
  });

  it("this computer's own state.json, damaged by hand: written again, though nothing is new", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m"));
    await mac.sync();
    await hub.put("devices/mac/state.json", "{ oops");
    await mac.sync();
    await win.sync();
    expect(win.ids()).toEqual(["m"]);
  });

  it("an old page of this computer never writes over what a newer one has saved", async () => {
    const mac = await new Computer("Mac").start();
    await mac.add(solve("m"));
    await mac.sync();
    const path = "devices/mac/state.json";
    const newer = hub.files().get(path)!.replace(`"v": ${FORMAT}`, `"v": ${FORMAT + 1}`);
    await hub.put(path, newer);
    await mac.add(solve("n", T + 1));
    await expect(mac.sync()).rejects.toThrow("old");
    expect(hub.files().get(path)).toBe(newer);
  });

  it("made public while it waited: nothing more is sent", async () => {
    const mac = await new Computer("Mac").start();
    await mac.add(solve("m"));
    await mac.sync();
    await mac.add(solve("n", T + 1));
    hub.before = (r) => {
      if (r.path.startsWith("/git/ref/")) hub.private = false;
      return undefined;
    };
    await expect(mac.sync()).rejects.toThrow("public");
    expect(saved()).toEqual({ m: 1 });
  });

  it("lines that look like solves and are none do not come in", async () => {
    const [mac, win] = await two();
    await mac.add(solve("m"));
    await mac.sync();
    const good = hub.files().get("devices/mac/solves/2026-11-02.jsonl")!.trim();
    const bad = [{ id: "" }, { id: "x1", timeMs: -5 }, { id: "x2", timeMs: null }, { id: "x3", moves: [{ move: "R" }] }, { id: "x4", scramble: 7 }, { id: "x5", endedAt: "yesterday" }, { id: "x6", sessionId: 3 }, { id: "x7", cfop: "none" }, { id: "x8", moves: [{ move: "hello", relativeMs: 4 }] }];
    await hub.put("devices/mac/solves/2026-11-02.jsonl", [good, ...bad.map((b) => JSON.stringify({ ...JSON.parse(good), ...b }))].join("\n"));
    await win.sync();
    expect(win.ids()).toEqual(["m"]);
  });

  it("two real-looking histories, every step at random, broken off again and again: nothing is lost, doubled or changed", async () => {
    for (let seed = 1; seed <= 12; seed++) {
      let x = seed * 7919;
      const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
      const pick = <A,>(l: readonly A[]) => l[Math.floor(rnd() * l.length)];
      hub = new FakeGitHub();
      const [mac, win] = await two();
      const real = new Map<string, string>();
      const gone = new Set<string>();
      let n = 0;
      const text = (s: SolveRecord) => JSON.stringify([s.id, s.timeMs, s.endedAt, s.scramble, s.moves]);
      for (let step = 0; step < 40; step++) {
        const c = pick([mac, win]);
        const what = rnd();
        if (what < 0.4) {
          const list = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => solve(`${seed}-${n++}`, T + Math.floor(rnd() * 6) * DAY + n, { timeMs: 9000 + n, sessionId: c === mac ? "s1" : "w1" }));
          await c.add(...list);
          for (const s of list) real.set(s.id, text(c.solves.get(s.id)!));
        } else if (what < 0.5 && c.ids().length) {
          const id = pick(c.ids());
          await Bun.sleep(1);
          await c.delete(id);
          gone.add(id);
        } else if (what < 0.55 && c.ids().length) await c.at(() => c.solves.patch([{ id: pick(c.ids()), set: { excluded: true } }]));
        else if (what < 0.6) await c.start();
        else {
          const [at, when] = [1 + Math.floor(rnd() * 14), pick(["before", "after"] as const)];
          let k = 0;
          if (rnd() < 0.6) hub[when] = () => (++k === at ? dead() : undefined);
          if (rnd() < 0.2) await Promise.allSettled([mac.sync(), win.sync()]);
          else await c.sync({ bring: rnd() < 0.8 }).catch(() => undefined);
          hub.before = hub.after = () => undefined;
        }
      }
      for (const c of [mac, win, mac, win, mac]) await c.sync();
      const want = [...real.keys()].filter((id) => !gone.has(id)).sort();
      expect(mac.ids()).toEqual(want);
      expect(win.ids()).toEqual(want);
      for (const c of [mac, win]) for (const s of c.solves.all()) expect(text(s)).toBe(real.get(s.id)!);
      expect(Object.keys(saved()).sort()).toEqual(want);
    }
  }, 120_000);
});
