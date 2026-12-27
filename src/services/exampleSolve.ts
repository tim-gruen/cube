/**
 * Example solves and the moments worth looking at in the user's own solves.
 * For any page (docs/coach/12-example-solves.md):
 *
 *   momentsFor(weakness, o)   one weakness on 2 or 3 of the newest solves: the
 *                             position, a better way and the reason. []: they
 *                             do not show it, so say nothing. For a component:
 *                             components/example/Moments
 *   solveToLookAt(weakness)   the one newest solve that shows it best, and its
 *                             2 or 3 stops
 *   lookAt(record)            any solve, its dearest stops
 *   sideBySide(record)        the whole solve and its example, step by step; the
 *                             example is worked out in a worker and remembered
 *                             for the visit
 *   choiceMoments(examples)   pairs passed over, from the F2L patterns
 *
 * Nothing starts by itself: a page asks, on a click or at rest, and passes a
 * signal to call it off. NEVER while a solve is timed. Reading goes in slices
 * of SLICE_MS; nothing is stored, stored solves are only read.
 */

import { FRAMES, type Face, type State, applyMoves, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { currentBoundaries } from "../hooks/useSolveInsights";
import { getDefaultVariant } from "../logic/algGroupConfig";
import type { ExampleAsked, ExampleFound } from "../logic/example/solver";
import { type SolveParts, type Stop, type Wanted, type Weakness, rankOf, shows, stopsOf, stopsToShow, wantedFor } from "../logic/example/stops";
import { type Step, exampleSteps, ownSteps } from "../logic/example/side";
import type { ExampleSolve, LastLayerAlgs } from "../logic/example/types";
import { type RawF2l, rawOfAttempt, rawOfSolve } from "../logic/f2lPatterns/rows";
import { heldSlot } from "../logic/f2lPatterns/held";
import type { PairSlot } from "../logic/lookahead/turns";
import { solveCases } from "../logic/solveCases";
import { frameForBottom } from "../logic/trainerCatalog";
import type { SolveRecord } from "../types/solve";
import { loadAlgGroup } from "./algorithmStore";
import { coachSolves } from "./coachData";
import type { ExampleAnswer } from "./exampleSolve.worker";
import { algsFingerprint } from "./insightStore";
import { loadSolveTracks, rotationSpansOf } from "./solveTracks";
import { getTrainerAttempts } from "./trainerStore";

export type { Weakness } from "../logic/example/stops";
/** A stop, and the solve it is in. */
export interface Moment extends Stop {
  solveId: string;
  at: number;
  /** Null: a try of the lookahead drill. */
  timeMs: number | null;
}
export interface Look {
  record: SolveRecord;
  /** At most three, in the order of the solve; []: nothing stands out in it. */
  stops: Stop[];
}

const SLICE_MS = 10;
/** Solves looked through for one that shows the weakness. */
const LOOKED_THROUGH = 30;
/** A cross needs the worker for each. */
const CROSSES_LOOKED_THROUGH = 10;
/** Solves read for the algorithms in use. */
const ALGS_FROM = 120;
/** Between two that show it about as well: the newer one. */
const OLDER = 0.97;
/** A moment for by itself has to have cost about this. */
const WORTH_MS = 350;
const ANY: Wanted = { kinds: ["wait", "way", "choice"] };

function slices(signal?: AbortSignal): () => Promise<void> {
  let until = performance.now() + SLICE_MS;
  return async () => {
    signal?.throwIfAborted();
    if (performance.now() < until) return;
    await new Promise((r) => setTimeout(r, 4));
    signal?.throwIfAborted();
    until = performance.now() + SLICE_MS;
  };
}

// ─── the last layer's algorithms ───

let algs: { key: string; found: Promise<LastLayerAlgs> } | null = null;
/** Those really done in the newest solves (the newest one per case), and the chosen ones of the sets for the others. */
function lastLayerAlgs(): Promise<LastLayerAlgs> {
  const solves = coachSolves().slice(0, ALGS_FROM);
  const key = `${algsFingerprint()}|${solves[0]?.id ?? ""}`;
  if (algs?.key === key) return algs.found;
  const found = (async () => {
    const out: LastLayerAlgs = { oll: {}, pll: {}, usual: { oll: {}, pll: {} } };
    for (const kind of ["oll", "pll"] as const)
      for (const c of loadAlgGroup(kind)) {
        const alg = getDefaultVariant(c)?.alg;
        if (alg) out.usual![kind][c.name] = alg;
      }
    const pace = slices();
    for (const s of solves) {
      await pace();
      try {
        const cases = solveCases(s, "CFOP", currentBoundaries(s));
        for (const kind of ["oll", "pll"] as const) {
          const c = cases[kind];
          if (c?.done) out[kind][c.name] ??= c.done.alg;
        }
      } catch {
        // not readable: the next one
      }
    }
    return out;
  })();
  algs = { key, found };
  return found;
}

// ─── the worker ───

let worker: Worker | null = null;
let asked = 0;
const waiting = new Map<number, { resolve: (f: ExampleFound) => void; reject: (e: unknown) => void }>();
async function ask(what: ExampleAsked): Promise<ExampleFound> {
  if (typeof Worker === "undefined") return (await import("../logic/example/solver")).workOut(what);
  if (!worker) {
    worker = new Worker(new URL("./exampleSolve.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<ExampleAnswer>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if ("found" in e.data) w?.resolve(e.data.found);
      else w?.reject(new Error(e.data.error));
    };
    worker.onerror = () => {
      for (const w of waiting.values()) w.reject(new Error("example solve"));
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = ++asked;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ id, ...what });
  });
}

const KEPT = 40;
const found = new Map<string, Promise<ExampleFound | null>>();
const scrambledOf = (r: SolveRecord): State => applyMoves(solvedState(), parseAlg(r.scramble));
function workedOut(record: SolveRecord): Promise<ExampleFound | null> {
  const face = currentBoundaries(record).find((b) => b.stage === "cross")?.detail as Face | undefined;
  const key = `${record.scramble}|${face}|${algsFingerprint()}`;
  const hit = found.get(key);
  if (hit) return hit;
  const p = face ? lastLayerAlgs().then((a) => ask({ state: scrambledOf(record), frameId: frameForBottom(face).id, algs: a })) : Promise.resolve(null);
  found.set(key, p);
  if (found.size > KEPT) found.delete(found.keys().next().value!);
  // another try next time
  p.catch(() => found.delete(key));
  return p;
}
/** The whole solve as an example, with the solve's own cross colour; null: no CFOP solve that can be read. */
export const exampleOf = async (record: SolveRecord): Promise<ExampleSolve | null> => (await workedOut(record))?.solve ?? null;

export interface Sides {
  own: Step[];
  example: Step[];
}
/** The solve and the example for its scramble; null: one of them cannot be read. */
export async function sideBySide(record: SolveRecord): Promise<Sides | null> {
  const [e] = await Promise.all([exampleOf(record), loadSolveTracks().catch(() => undefined)]);
  const p = partsOf(record);
  return e && p && { own: ownSteps({ f2l: p.f2l, ...p.parts }), example: exampleSteps(e, scrambledOf(record)) };
}

// ─── the moments ───

function partsOf(record: SolveRecord): { f2l: RawF2l; parts: Omit<SolveParts, "f2l"> } | null {
  const bs = currentBoundaries(record);
  const f2l = rawOfSolve(record, bs, rotationSpansOf(record));
  if (!f2l) return null;
  const at = (stage: string) => bs.find((b) => b.stage === stage)?.moveIndex;
  const end = at("f2l-4")!;
  const oll = at("oll");
  return { f2l, parts: { scrambled: scrambledOf(record), cross: record.moves.slice(0, at("cross")! + 1), ...(oll !== undefined && { last: { moves: record.moves.slice(end + 1), oll: Math.max(0, oll - end) } }) } };
}
/** All of a solve's stops; `cross`: with the cross, which waits for the worker. */
async function stopsIn(record: SolveRecord, a: LastLayerAlgs, cross: boolean): Promise<Stop[]> {
  try {
    const p = partsOf(record);
    if (!p) return [];
    const good = cross ? await workedOut(record).catch(() => null) : null;
    return stopsOf({ f2l: p.f2l, ...p.parts, algs: a, goodCross: good?.cross ?? null });
  } catch {
    return [];
  }
}
const ready = async () => (await Promise.all([lastLayerAlgs(), loadSolveTracks().catch(() => undefined)]))[0];

/** One solve's dearest stops. */
export async function lookAt(record: SolveRecord, weakness: Weakness | null = null): Promise<Look> {
  const a = await ready();
  return { record, stops: stopsToShow(await stopsIn(record, a, true), weakness ? wantedFor(weakness) : ANY) };
}

/** Of the newest solves the one that shows the weakness best; null: none has two moments worth looking at. */
export async function solveToLookAt(weakness: Weakness | null, signal?: AbortSignal): Promise<Look | null> {
  const a = await ready();
  const named = weakness && wantedFor(weakness);
  const wanted = named?.kinds.length ? named : ANY;
  const cross = wanted.kinds.includes("cross");
  const pace = slices(signal);
  let best: { score: number; look: Look } | null = null;
  for (const [i, record] of coachSolves().slice(0, cross ? CROSSES_LOOKED_THROUGH : LOOKED_THROUGH).entries()) {
    await pace();
    const stops = await stopsIn(record, a, cross);
    const score = shows(stops, wanted) * OLDER ** i;
    if (score > (best?.score ?? 0)) best = { score, look: { record, stops: stopsToShow(stops, wanted) } };
  }
  return best?.look ?? null;
}

/**
 * One weakness on `solves` (default 3) of the newest solves, the newest first:
 * the dearest moment of each. Fewer than two show it: [], for one is an
 * accident. Also [] for a weakness that has no moment to look at (turning an
 * algorithm slowly, stopping the timer).
 */
export async function momentsFor(weakness: Weakness, o: { solves?: number; signal?: AbortSignal } = {}): Promise<Moment[]> {
  const wanted = wantedFor(weakness);
  if (!wanted.kinds.length) return [];
  const a = await ready();
  const cross = wanted.kinds.includes("cross");
  const pace = slices(o.signal);
  const out: Moment[] = [];
  for (const record of coachSolves().slice(0, cross ? CROSSES_LOOKED_THROUGH : LOOKED_THROUGH)) {
    await pace();
    const stops = await stopsIn(record, a, cross);
    // the kind that shows it best comes first, another one only where that is missing
    const mine = stops
      .flatMap((s) => (s.ms >= WORTH_MS && rankOf(s, wanted) !== null ? [{ s, rank: rankOf(s, wanted)! }] : []))
      .sort((x, y) => x.rank - y.rank || y.s.ms - x.s.ms)[0]?.s;
    if (mine) out.push({ ...mine, solveId: record.id, at: record.endedAt, timeMs: record.timeMs });
    if (out.length >= (o.solves ?? 3)) break;
  }
  return out.length >= 2 ? out : [];
}

/** Pairs that were passed over (example/choiceHabit `examples`), as moments. */
export async function choiceMoments(examples: readonly { id: string; src: "drill" | "solve"; slot: PairSlot }[], max = 3): Promise<Moment[]> {
  const a = await ready();
  const solves = new Map(coachSolves().map((s) => [s.id, s]));
  const tries = getTrainerAttempts();
  const out: Moment[] = [];
  for (const e of examples) {
    if (out.length >= max) break;
    const record = e.src === "solve" ? solves.get(e.id) : undefined;
    const attempt = e.src === "drill" ? tries.find((t) => t.id === e.id) : undefined;
    const raw = attempt ? rawOfAttempt(attempt) : record ? (partsOf(record)?.f2l ?? null) : null;
    if (!raw) continue;
    const stops = record ? await stopsIn(record, a, false) : stopsOf({ f2l: raw, scrambled: raw.start, cross: [] });
    // the pair it is about: another one of the same F2L may not show the habit
    const stop = stops.find((s) => s.kind === "choice" && heldSlot(s.own!.watch!, FRAMES[s.frameId], raw.frame) === e.slot);
    if (stop) out.push({ ...stop, solveId: e.id, at: (record ?? attempt)!.endedAt, timeMs: record?.timeMs ?? null });
  }
  return out;
}

