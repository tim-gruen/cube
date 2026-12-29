/**
 * What the made-up solvers share (syntheticHistory: the plain one of the
 * tests, human: the one measured against real solves): chance from a seed,
 * algorithms as face turns, and a list of timed turns as the record the app
 * would have saved. DEV ONLY: nothing in the app imports it.
 */

import { type Frame, applyMoves, formatAlg, invert, parseAlg, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import type { SolveRecord } from "../types/solve";
import type { Slot } from "../logic/insights/types";
import { casesOf } from "../logic/coach/cases";
import { computeStageBoundaries } from "../logic/stageDetection/methodTracker";
import { cfopStageDetector } from "../logic/stageDetection/cfopStages";
import { STAGES_VERSION } from "../logic/stageDetection/lastLayerShared";

export const SLOTS: Slot[] = ["FR", "FL", "BR", "BL"];
export const AUFS = ["", "U", "U2", "U'"];
/** Into the slot and out again: breaks nothing that is solved. */
export const DETOUR: Record<Slot, string[]> = { FR: ["R", "U", "R'", "U"], FL: ["L'", "U'", "L", "U'"], BR: ["R'", "U'", "R", "U'"], BL: ["L", "U", "L'", "U"] };
export const CROSS_FACES = ["R", "L", "F", "B", "D", "U"];

export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return {
    next,
    normal,
    pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)],
    /** Lognormal with this mean and this relative spread. */
    spread: (m: number, cv: number) => {
      const s2 = Math.log(1 + cv * cv);
      return m * Math.exp(normal() * Math.sqrt(s2) - s2 / 2);
    },
  };
}
export type Rng = ReturnType<typeof rng>;

/** Face turns of an algorithm, centres where they are; neighbours on one face joined. */
const turnsCache = new Map<string, string[]>();
export function turns(alg: string): string[] {
  let t = turnsCache.get(alg);
  if (!t) turnsCache.set(alg, (t = joined(formatAlg(toFaceTurns(alg).moves).split(" ").filter(Boolean))));
  return t;
}
const quarter = (m: string) => (m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1);
export function joined(moves: readonly string[]): string[] {
  const out: string[] = [];
  for (const m of moves) {
    const last = out.at(-1);
    if (last?.[0] !== m[0]) out.push(m);
    else {
      const q = (quarter(last) + quarter(m)) % 4;
      out.pop();
      if (q) out.push(m[0] + ["", "", "2", "'"][q]);
    }
  }
  return out;
}
/** A canonical turn (cross on D) as the physical face it is, held in `frame`. */
export const physical = (frame: Frame, m: string) => frame.face[m[0] as keyof typeof frame.face] + m.slice(1);

export const weighted = (r: Rng, kind: "oll" | "pll") => {
  const cs = casesOf(kind);
  let x = r.next() * cs.reduce((a, c) => a + c.chance!, 0);
  for (const c of cs) if ((x -= c.chance!) <= 0) return c.name;
  return cs[cs.length - 1].name;
};

/** The solve these turns make: its scramble is their inverse, its stages are detected as in a recorded one. */
export function recordOf({ id, sessionId, timed, endedAt, moveCount }: { id: string; sessionId: string; timed: readonly { move: string; relativeMs: number }[]; endedAt: number; moveCount: number }): SolveRecord {
  const scramble = formatAlg(invert(parseAlg(timed.map((x) => x.move).join(" "))));
  const timeMs = timed[timed.length - 1].relativeMs;
  const startedAt = endedAt - timeMs;
  return {
    id,
    sessionId,
    method: "CFOP",
    startMethod: "cube-move",
    stopMethod: "cube-solved",
    timerStartedAt: startedAt,
    firstMoveAt: startedAt,
    timeToFirstMoveMs: 0,
    endedAt,
    timeMs,
    scramble,
    scrambleMoves: scramble.split(" "),
    moves: timed.map((x) => ({ ...x, timestamp: startedAt + x.relativeMs, phase: "active" as const })),
    reducedMoves: [],
    moveCount,
    tps: moveCount / (timeMs / 1000),
    cfop: computeStageBoundaries(cfopStageDetector, [...timed], applyMoves(solvedState(), scramble)),
    roux: [],
    lbl: [],
    stagesVersion: STAGES_VERSION,
    isDNF: false,
  };
}

/** A turn, or one with its own time after the turn before. */
export type Step = string | { move: string; gap: number };
/** Every step a list of turns, a half turn in two quarters as the cube reports it. */
export const quartersOf = (alg: string): string[] => turns(alg).flatMap((m) => (m.endsWith("2") ? [m[0], m[0]] : [m]));

const FIRST = ["F", "R'", "D", "L", "B'", "D'", "F'"];
const PAIRS = ["U R U' R'", "U' L' U L", "U L U' L'", "U' R' U R"];
let count = 0;
/** A solve with these turns in the last layer, 100 ms apart after a look; how it got there is always the same. */
export function lastLayerSolve(oll: readonly Step[], pll: readonly Step[], look = 800): SolveRecord {
  let at = 0;
  const timed: { move: string; relativeMs: number }[] = [];
  const add = (steps: readonly Step[], first: number) =>
    steps.forEach((s, i) => {
      const { move, gap } = typeof s === "string" ? { move: s, gap: i ? 100 : first } : s;
      timed.push({ move, relativeMs: (at += gap) });
    });
  add(FIRST, 0);
  for (const p of PAIRS) add(quartersOf(p), 500);
  add(oll, look);
  add(pll, look);
  const id = `s${count++}`;
  return recordOf({ id, sessionId: "a", timed, endedAt: 1_700_000_000_000 + count * 60_000, moveCount: timed.length });
}
