/**
 * The solver of the steps (cross, XCross, pair, blocks): their tables are kept
 * in the browser, and built the quick way when they are not there yet
 * (logic/stageTables). Speaks cubecore's worker protocol; a scramble is only
 * the case here, the way to it is the other worker's (cubecoreSolver).
 *
 * Whoever asks about a step whose tables are there does not wait for those of
 * another one being read. Answers about one step come in the order asked.
 */

import { type AnyStageDef, FRAMES, isLseStage } from "@wodzik/cubecore/core";
import { indexedDbTableStore, lseSolver, preloadStageTables, solveRequest, stageSolver } from "@wodzik/cubecore/solve";
import { drawCase } from "../logic/stageCases";
import { buildTable, mainKey, turnedTable } from "../logic/stageTables";

const kept = typeof indexedDB === "undefined" ? null : indexedDbTableStore();

/** Tables on their way or just made: the next step often needs the same one. Let go once it is quiet. */
const mains = new Map<string, Promise<Int8Array | null>>();
let letGo: ReturnType<typeof setTimeout> | undefined;
function main(key: string): Promise<Int8Array | null> {
  let hit = mains.get(key);
  if (!hit) {
    hit = (async () => {
      const saved = await kept?.get(key).catch(() => null);
      if (saved?.length) return saved;
      const built = buildTable(key);
      // Not waited for: the case is.
      if (built) void kept?.set(key, built).catch(() => undefined);
      return built;
    })();
    mains.set(key, hit);
  }
  clearTimeout(letGo);
  letGo = setTimeout(() => mains.clear(), 10_000);
  return hit;
}
const store = {
  get: async (key: string) => {
    // Between two tables whoever has theirs gets an answer.
    await new Promise((go) => setTimeout(go));
    const table = await main(mainKey(key));
    return table && turnedTable(key, table);
  },
  // Only what this could not build itself.
  set: async (key: string, table: Int8Array) => void (await kept?.set(key, table)),
};

const ready = new Map<string, Promise<void>>();
function prepare(stage: AnyStageDef): Promise<void> {
  const key = JSON.stringify(stage);
  let hit = ready.get(key);
  if (!hit) {
    hit = isLseStage(stage) ? Promise.resolve().then(() => void lseSolver(stage)) : preloadStageTables([stage], store).then(() => void stageSolver(stage));
    ready.set(key, hit);
    hit.catch(() => ready.delete(key));
  }
  return hit;
}

type Request = Parameters<typeof solveRequest>[0];
async function answer(r: Request): Promise<unknown> {
  if (r.op === "warmUp") {
    for (const s of r.stages) await prepare(s);
    return true;
  }
  if (!("stage" in r)) throw new Error(`${r.op} is not about a step`);
  await prepare(r.stage);
  if (r.op !== "stageScramble") return solveRequest(r);
  return drawCase(r.stage, r.length, r.frameId === undefined ? undefined : FRAMES[r.frameId]);
}

const post = (m: unknown) => (self as unknown as { postMessage: (m: unknown) => void }).postMessage(m);
self.onmessage = (e: MessageEvent<{ id: number; request: Request }>) => {
  const { id, request } = e.data;
  answer(request).then(
    (value) => post({ id, ok: true, value }),
    (err) => post({ id, ok: false, error: err instanceof Error ? err.message : String(err) })
  );
};
