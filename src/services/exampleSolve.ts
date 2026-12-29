/**
 * Example solves and the moments worth looking at in the user's own solves.
 * For any page (docs/coach/12-example-solves.md):
 *
 *   momentsFor(weakness, o)   one weakness on 2 or 3 of the newest solves: the
 *                             position, a better way and the reason. []: they
 *                             do not show it, so say nothing. For a component:
 *                             components/example/Moments
 *   lookAt(record, takeaway)  any solve: what its analysis says first, then its
 *                             dearest stops, and what went well in it if that is rare
 *   goodSolve()               one of the newest solves with something that went
 *                             well and why; null: nothing worth saying today
 *   sideBySide(record)        the whole solve and its example, step by step; the
 *                             example is worked out in a worker and remembered
 *                             for the visit
 *   demoFor(of)               an F2L shown at the own speed without the stops,
 *                             the next pair in colour ahead (logic/example/demo)
 *   choiceMoments(examples)   pairs passed over, from the F2L patterns
 *
 * Nothing starts by itself: a page asks, on a click or at rest, and passes a
 * signal to call it off. NEVER while a solve is timed. Reading goes in slices
 * of SLICE_MS; nothing is stored, stored solves are only read.
 */

import { FRAMES, type Face, type State, applyMoves, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { currentBoundaries } from "../hooks/useSolveInsights";
import { getDefaultVariant } from "../logic/algGroupConfig";
import type { ExampleAsked, ExampleFound, PairsAsked } from "../logic/example/solver";
import { type Demo, type Turned, type Waits, GOOD_TURNS, demoOf, gripOf, waitsOf } from "../logic/example/demo";
import { type Measures, FEWEST, measure, praiseOf } from "../logic/example/praise";
import { type SolveParts, type Stop, type Wanted, type Weakness, MAX_STOPS, rankOf, stopsOf, stopsToShow, wantedFor } from "../logic/example/stops";
import { type Unit, takeawayStop, wantedForTakeaway } from "../logic/example/takeawayStop";
import { heldAt } from "../logic/insights/f2lFlow";
import type { Takeaway } from "../logic/insights/takeaway";
import { type Step, exampleSteps, ownSteps } from "../logic/example/side";
import type { ExampleSolve, LastLayerAlgs } from "../logic/example/types";
import { type RawF2l, rawOfAttempt, rawOfSolve } from "../logic/f2lPatterns/rows";
import { heldSlot } from "../logic/f2lPatterns/held";
import { ownTurnMs } from "../logic/lookahead/free";
import type { PairSlot } from "../logic/lookahead/turns";
import { solveCases } from "../logic/solveCases";
import { frameForBottom } from "../logic/trainerCatalog";
import type { SolveRecord } from "../types/solve";
import type { TrainerAttempt } from "../types/trainer";
import { loadAlgGroup } from "./algorithmStore";
import { caseSolves, coachSolves } from "./coachData";
import type { ExampleAnswer } from "./exampleSolve.worker";
import { algsFingerprint } from "./insightStore";
import { heldSolve, loadSolveTracks, rotationSpansOf } from "./solveTracks";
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
/** A moment for by itself has to have cost about this. */
const WORTH_MS = 350;
/** Something good is only looked for in these; so it is news, and does not come every day. */
const GOOD_FROM = 5;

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
  const solves = caseSolves().slice(0, ALGS_FROM);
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
const waiting = new Map<number, { resolve: (f: never) => void; reject: (e: unknown) => void }>();
function ask(what: ExampleAsked): Promise<ExampleFound>;
function ask(what: PairsAsked): Promise<Turned | null>;
async function ask(what: ExampleAsked | PairsAsked): Promise<ExampleFound | Turned | null> {
  if (typeof Worker === "undefined") {
    const s = await import("../logic/example/solver");
    return "pairsIn" in what ? s.workOutPairs(what) : s.workOut(what);
  }
  if (!worker) {
    worker = new Worker(new URL("./exampleSolve.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<ExampleAnswer>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if ("found" in e.data) w?.resolve(e.data.found as never);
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

function partsOf(recorded: SolveRecord): { f2l: RawF2l; parts: Omit<SolveParts, "f2l"> } | null {
  const record = heldSolve(recorded);
  const bs = currentBoundaries(record);
  const f2l = rawOfSolve(record, bs, rotationSpansOf(record));
  if (!f2l) return null;
  const at = (stage: string) => bs.find((b) => b.stage === stage)?.moveIndex;
  const end = at("f2l-4")!;
  const oll = at("oll");
  return { f2l, parts: { scrambled: scrambledOf(record), crossGrip: heldAt(record, 0), cross: record.moves.slice(0, at("cross")! + 1), ...(oll !== undefined && { last: { moves: record.moves.slice(end + 1), oll: Math.max(0, oll - end) } }) } };
}
/** All of a solve's stops; `cross`: with the length of the cross, which waits for the worker. */
async function stopsIn(record: SolveRecord, a: LastLayerAlgs, cross: boolean, about: Wanted | null = null): Promise<Stop[]> {
  try {
    const p = partsOf(record);
    if (!p) return [];
    const good = cross ? await workedOut(record).catch(() => null) : null;
    return stopsOf({ f2l: p.f2l, ...p.parts, algs: a, goodCross: good?.cross ?? null }, about);
  } catch {
    return [];
  }
}
const ready = async () => (await Promise.all([lastLayerAlgs(), loadSolveTracks().catch(() => undefined)]))[0];

const measures = new Map<string, Measures | null>();
/** What the newest solves were like, `without` this one. */
async function usual(without: string, signal?: AbortSignal): Promise<Measures[]> {
  const pace = slices(signal);
  const out: Measures[] = [];
  for (const r of coachSolves().slice(0, LOOKED_THROUGH + 1)) {
    if (r.id === without) continue;
    await pace();
    if (!measures.has(r.id)) {
      const p = safeParts(r);
      if (measures.size > 4 * LOOKED_THROUGH) measures.clear();
      measures.set(r.id, p && measure({ f2l: p.f2l, ...p.parts }));
    }
    const m = measures.get(r.id);
    if (m) out.push(m);
  }
  return out;
}
const safeParts = (r: SolveRecord) => {
  try {
    return partsOf(r);
  } catch {
    return null;
  }
};

const UNITS = ["cross", "f2l-1", "f2l-2", "f2l-3", "f2l-4", "oll", "pll"];
/** The moves of a part of the solve, by its analysis's name. */
function unitOf(record: SolveRecord, name: string | null, cross: Unit["frame"]): Unit | null {
  const n = UNITS.indexOf(name ?? "");
  const at = (i: number) => currentBoundaries(record).find((b) => b.stage === UNITS[i])?.moveIndex;
  const [before, end] = [n > 0 ? at(n - 1) : -1, at(n)];
  if (n < 0 || before === undefined || (end === undefined && n < 6)) return null;
  const from = before + 1;
  const held = heldAt(heldSolve(record), from);
  return { from, to: n === 6 ? record.moves.length : end! + 1, n, frame: held?.face.D === cross.face.D ? held : cross };
}

/** One solve: what its analysis says first (`takeaway`), its dearest stops, and what went well if that is rare. */
export async function lookAt(record: SolveRecord, takeaway: Takeaway | null = null): Promise<Look> {
  const a = await ready();
  const p = safeParts(record);
  const stops = await stopsIn(record, a, true, takeaway && wantedForTakeaway(takeaway));
  const first = p && takeaway && takeawayStop(takeaway, stops, p.parts.scrambled, record.moves, unitOf(record, takeaway.unit, p.f2l.frame), a);
  // (a cross picked and planned without a limit is no feat)
  const good = p && !record.crossPractice && praiseOf({ f2l: p.f2l, ...p.parts }, await usual(record.id));
  const others = stopsToShow(
    stops.filter((s) => s.ms >= WORTH_MS && s.n !== first?.n && s.kind !== "before-oll"),
    { kinds: [] },
    MAX_STOPS - (first ? 1 : 0) - (good ? 1 : 0)
  );
  return { record, stops: [...(first ? [first] : []), ...others, ...(good ? [good] : [])] };
}

/** Of the newest solves the newest that had something good and rare in it; null: none, so say nothing. */
export async function goodSolve(signal?: AbortSignal): Promise<Moment | null> {
  await loadSolveTracks().catch(() => undefined);
  const pace = slices(signal);
  for (const record of coachSolves().slice(0, GOOD_FROM)) {
    const others = await usual(record.id, signal);
    if (others.length < FEWEST) return null;
    await pace();
    const p = safeParts(record);
    const good = p && praiseOf({ f2l: p.f2l, ...p.parts }, others);
    if (good) return { ...good, solveId: record.id, at: record.endedAt, timeMs: record.timeMs };
  }
  return null;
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
    const stops = await stopsIn(record, a, cross, wanted);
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
  const solves = new Map(caseSolves().map((s) => [s.id, s]));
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

/** An F2L to look at, and how long the solver waited in it. */
export interface Shown {
  raw: RawF2l;
  demo: Demo;
  /** Null: two pairs went in at once. */
  waits: Waits | null;
}
/** The first steps of the drill have no beat: their measure is the own turning, as their judge has it (lookahead/free). */
function rawOfTry(a: TrainerAttempt): RawF2l | null {
  if (a.pace) return rawOfAttempt(a);
  const raw = rawOfAttempt({ ...a, pace: 60 });
  return raw && { ...raw, pace: Math.round(60_000 / ownTurnMs(raw)) };
}
/** Null: that F2L cannot be shown (not CFOP, no longer stored). */
export async function demoFor(of: SolveRecord | TrainerAttempt | { solveId: string }): Promise<Shown | null> {
  await loadSolveTracks().catch(() => undefined);
  const what = "solveId" in of ? (caseSolves().find((s) => s.id === of.solveId) ?? getTrainerAttempts().find((a) => a.id === of.solveId)) : of;
  if (!what) return null;
  const raw = "caseState" in what ? rawOfTry(what) : (safeParts(what as SolveRecord)?.f2l ?? null);
  if (!raw) return null;
  const own = demoOf(raw, null);
  const demo = own?.from === "own" && own.tokens.length <= GOOD_TURNS ? own : demoOf(raw, await ask({ state: raw.start, pairsIn: gripOf(raw).id }));
  return demo && { raw, demo, waits: waitsOf(raw, demo.beatMs) };
}
