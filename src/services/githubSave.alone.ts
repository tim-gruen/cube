/**
 * When the copy to GitHub is made: never while somebody solves, scrambles or
 * has a case to look at. The worker is a stand-in that notes its jobs; what it
 * does is tested in githubSync/run.test.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, setSystemTime, spyOn } from "bun:test";
import "../testSetup";
import { IDBFactory } from "fake-indexeddb";
import { noteTurn, setAttemptRunning } from "./attemptState";
import { recordDb, storageReady } from "./db";
import { LINK_KEY, readLink } from "./githubLink";
import { startSaving } from "./githubSave";
import type { SyncResult } from "./githubSync/run";
import type { FromWorker, ToWorker } from "./githubSync/sync.worker";
import { setQuiet } from "./voice";

const MIN = 60_000;
const g = globalThis as Record<string, unknown>;
const before = { window: g.window, document: g.document, Worker: g.Worker, indexedDB: g.indexedDB };
let clock = 1000;
let ticks: { fn: () => void; ms: number }[] = [];
let jobs: ToWorker[] = [];
let workers: FakeWorker[] = [];
class FakeWorker {
  onmessage: ((e: { data: FromWorker }) => void) | null = null;
  onerror = null;
  heard: ToWorker[] = [];
  constructor() {
    workers.push(this);
  }
  postMessage(m: ToWorker) {
    if ("do" in m) jobs.push(m);
    else this.heard.push(m);
  }
  terminate() {}
  tell(data: FromWorker) {
    this.onmessage?.({ data });
  }
}
const done: SyncResult = { savedAt: 1, sent: true, solves: 0, tries: 0, others: [], computers: [], tookBack: 0, tracksIn: 0, notIn: false, newer: null };
const settle = () => Bun.sleep(5);
const real = { setInterval: globalThis.setInterval, setTimeout: globalThis.setTimeout };
/** Time goes on in steps of a second, with everything that is due. */
async function pass(ms: number, turning = false): Promise<void> {
  for (const end = clock + ms; clock < end; ) {
    clock += 1000;
    setSystemTime(new Date(T + clock));
    if (turning) noteTurn(clock);
    for (const t of ticks) if (clock % t.ms === 0) t.fn();
    if (clock % 15_000 === 0) await settle();
  }
  await settle();
}
const T = Date.UTC(2026, 11, 27);
const doc = Object.assign(new EventTarget(), { hidden: false });
const hide = async (hidden: boolean) => {
  doc.hidden = hidden;
  doc.dispatchEvent(new Event("visibilitychange"));
  await settle();
};
const changed = () => (recordDb.changedAt = Date.now());
async function answer(a: FromWorker = { ok: { ...done, savedAt: Date.now() } }) {
  workers.at(-1)!.tell(a);
  await settle();
}
let perf: ReturnType<typeof spyOn>;

beforeAll(async () => {
  Object.assign(g, { window: new EventTarget(), document: doc, Worker: FakeWorker, indexedDB: new IDBFactory(), __BUILD_ID__: "test" });
  await storageReady();
  expect(recordDb.mode).toBe("db");
  perf = spyOn(performance, "now").mockImplementation(() => clock);
  g.setInterval = (fn: () => void, ms: number) => ticks.push({ fn, ms });
  localStorage.setItem(LINK_KEY, JSON.stringify({ repo: "me/data", token: "t", device: { id: "pc", name: "PC" }, bring: true, savedAt: null, trouble: null, since: null }));
  setSystemTime(new Date(T + clock));
  startSaving();
  await settle();
});
afterAll(() => {
  perf.mockRestore();
  setSystemTime();
  g.setInterval = real.setInterval;
  Object.assign(g, before);
  localStorage.removeItem(LINK_KEY);
});
beforeEach(async () => {
  if (jobs.length > 0) await answer();
  await pass(1000);
  jobs = [];
});
const clockRuns = {};
const looks = {};
afterEach(() => {
  setAttemptRunning(clockRuns, false);
  setQuiet(looks, false);
});

describe("when it is saved", () => {
  it("as the page is opened, once; without a change never again", async () => {
    await pass(60 * MIN);
    expect(jobs).toEqual([]);
  });

  it("not in twenty minutes of practice, however much was solved; three minutes after the last turn", async () => {
    for (let i = 0; i < 20; i++) {
      changed();
      await pass(MIN, true);
    }
    expect(jobs).toEqual([]);
    await pass(2 * MIN);
    expect(jobs).toEqual([]);
    await pass(2 * MIN);
    expect(jobs.length).toBe(1);
  });

  it("not while a clock runs: not after a long wait, not as the page is hidden, not as it is seen again", async () => {
    setAttemptRunning(clockRuns, true);
    changed();
    await pass(30 * MIN);
    await hide(true);
    await pass(15 * MIN);
    await hide(false);
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(jobs).toEqual([]);
    setAttemptRunning(clockRuns, false);
    await hide(true);
    expect(jobs.length).toBe(1);
    // it may be closed next: nothing is waited for
    expect(jobs[0]).toMatchObject({ do: "sync", input: { bring: false } });
    await hide(false);
  });

  it("what comes from the other computer waits for the hands, for a case that is looked at, and for a clock", async () => {
    changed();
    noteTurn(clock);
    await pass(4 * MIN);
    expect(jobs.length).toBe(1);
    const w = workers.at(-1)!;
    const timers: (() => void)[] = [];
    g.setTimeout = (fn: () => void) => timers.push(fn);
    const look = () => timers.splice(0).forEach((f) => f());
    try {
      noteTurn(clock);
      w.tell({ ask: "free", id: 1, value: null });
      clock += 5000;
      look();
      expect(w.heard).toEqual([]);
      setQuiet(looks, true);
      clock += 20_000;
      look();
      expect(w.heard).toEqual([]);
      setQuiet(looks, false);
      setAttemptRunning(clockRuns, true);
      clock += 20_000;
      look();
      expect(w.heard).toEqual([]);
      setAttemptRunning(clockRuns, false);
      clock += 6000;
      look();
    } finally {
      g.setTimeout = real.setTimeout;
    }
    await settle();
    expect(w.heard).toEqual([{ answer: 1, value: undefined }]);
  });

  it("a clock or a case that was left alone does not stop it for ever", async () => {
    changed();
    noteTurn(clock);
    await pass(4 * MIN);
    const w = workers.at(-1)!;
    setQuiet(looks, true);
    clock += 4 * MIN;
    w.tell({ ask: "free", id: 2, value: null });
    await settle();
    expect(w.heard.length).toBe(1);
  });

  it("what failed is tried later and later; a token that is no good not again", async () => {
    changed();
    noteTurn(clock);
    await pass(4 * MIN);
    await answer({ trouble: "offline", status: 0 });
    expect(readLink()!.trouble).toBe("offline");
    jobs = [];
    await pass(45_000);
    expect(jobs).toEqual([]);
    await pass(MIN);
    expect(jobs.length).toBe(1);
    await answer({ trouble: "token", status: 401 });
    jobs = [];
    changed();
    await pass(40 * MIN);
    await hide(true);
    await hide(false);
    window.dispatchEvent(new Event("online"));
    await pass(MIN);
    expect(jobs).toEqual([]);
  });
});
