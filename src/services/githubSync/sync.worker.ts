/** Saves to GitHub away from the page: reading thousands of solves, comparing and sending them costs it nothing. One worker a round (services/githubSave). */

import { DB_NAME, type RecordName } from "../dbRecords";
import { GitHub, SyncError, type Trouble } from "./api";
import { type SyncInput, type SyncResult, syncRun } from "./run";
import { SyncStore } from "./store";

export type ToWorker = { do: "check"; repo: string; token: string } | { do: "sync"; repo: string; token: string; input: SyncInput } | { answer: number; value: unknown } | { answer: number; failed: true };
export type FromWorker =
  | { ok: SyncResult | null }
  | { trouble: Trouble | "database"; status: number }
  /** Written to the database: the other tabs know, the page that asked reads it. */
  | { told: RecordName; ids: string[] }
  /** The page is asked, and answers with the number. */
  | { ask: "sessions" | "extras" | "free"; id: number; value: unknown };

const post = (m: FromWorker) => (self as unknown as { postMessage: (m: FromWorker) => void }).postMessage(m);
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let asked = 0;
const ask = <T>(what: "sessions" | "extras" | "free", value: unknown = null) =>
  new Promise<T>((resolve, reject) => {
    waiting.set(++asked, { resolve: resolve as (v: unknown) => void, reject });
    post({ ask: what, id: asked, value });
  });

async function sync(api: GitHub, input: SyncInput): Promise<SyncResult> {
  const store = await SyncStore.open(indexedDB);
  const tabs = new BroadcastChannel(DB_NAME);
  try {
    return await syncRun(api, store, input, {
      sessions: (list) => ask("sessions", list),
      extras: (data) => ask("extras", data),
      free: () => ask("free"),
      changed: (name: RecordName, ids) => {
        tabs.postMessage({ store: name, ids });
        post({ told: name, ids });
      },
      wait: (ms) => new Promise((r) => setTimeout(r, ms)),
      now: () => Date.now(),
    });
  } finally {
    tabs.close();
    store.close();
  }
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if ("answer" in data) {
    const asker = waiting.get(data.answer);
    if ("failed" in data) asker?.reject(new Error("the page could not store it"));
    else asker?.resolve(data.value);
    waiting.delete(data.answer);
    return;
  }
  try {
    const api = new GitHub(data.repo, data.token);
    if (data.do === "check") {
      await api.open();
      await api.tryToWrite();
      post({ ok: null });
    } else post({ ok: await sync(api, data.input) });
  } catch (err) {
    post(err instanceof SyncError ? { trouble: err.trouble, status: err.status } : { trouble: "database", status: 0 });
  }
};
