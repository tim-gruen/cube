/** The costs of the user's algorithms (logic/myAlgs/costs), a second of work, away from the page. */

import { type AlgCost, costsOf } from "../logic/myAlgs/costs";
import type { Execution } from "../logic/algReport/types";

/** `runs`: by solve, as JSON. `sets`: what the storage has of the user's own algorithms, which a worker cannot see. */
export interface CostsAsked {
  runs: string[];
  sets: Record<string, string>;
}
export type CostsAnswer = { costs: AlgCost[] } | { error: string };

const post = (a: CostsAnswer) => (self as unknown as { postMessage: (m: CostsAnswer) => void }).postMessage(a);
self.onmessage = (e: MessageEvent<CostsAsked>) => {
  const sets = new Map(Object.entries(e.data.sets));
  const storage = { getItem: (k: string) => sets.get(k) ?? null, setItem: (k: string, v: string) => void sets.set(k, v), removeItem: (k: string) => void sets.delete(k) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  try {
    post({ costs: costsOf(e.data.runs.flatMap((r) => JSON.parse(r) as Execution[])) });
  } catch (err) {
    post({ error: String(err) });
  }
};
