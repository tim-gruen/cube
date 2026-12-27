/**
 * "From the last pair into the OLL": the last pair and the OLL as one stretch.
 * What it trains is in neither of the two: the eyes go to the top while the
 * pair still goes in. First only the edges: dot, line, L or cross;
 * that is half of the case, and coaches do not agree that more can be seen
 * (docs/coach/06-coaching-evidence.md, recommendation 7; 10-last-layer.md).
 *
 * What is read from the turns: the stop from the pair's last turn until the
 * algorithm is under way. A stop after a turn of the top is told apart: the
 * hands had begun before the eyes were done, which is another habit than
 * looking late. What came after the OLL is not judged.
 *
 * "From the OLL into the PLL" is the same one step later (`PllFlowTry`): the
 * eyes are on the corners in front while the OLL ends. Read the same way.
 *
 * Pure.
 */

import { FRAMES, type Frame, type State, applyMove, applyMoves, checks, invert, isSolved, parseAlg, solvedState, toFaceTurns, unreframe, view } from "@wodzik/cubecore/core";
import { F2L_CASES, type F2LSlot, OLL_CASES, PLL_CASES, recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { clearly, compare } from "../coach/stats";
import { algEffort } from "../crossCoach/algEffort";
import { MIN_COMPARE, RECENT } from "../crossTraining/trends";
import { type Group, reduceGroups, variants } from "../insights/algCompare";
import type { LastLayer } from "./alikes";
import { type View, viewOf } from "../recognition/cues";
import { heldMove } from "./hold";
import { FLOW_MS } from "./lastTurn";
import type { TimedMove } from "./turns";

const AUFS = ["", "U", "U2", "U'"] as const;
const SLOTS: readonly F2LSlot[] = ["FR", "FL", "BR", "BL"];
/** A pair to put in without thinking: the eyes have something else to do. Turns of its algorithm. */
const EASY_PAIR = 8;

const lengthOf = (alg: string) => alg.split(/\s+/).filter((t) => t && !/^[xyz]/.test(t)).length;

/** Cross and three pairs done; an easy last pair in any slot, any OLL and PLL after it (put in another way, it is another OLL). */
export function flowCase(frame: Frame, random: () => number = Math.random): State {
  const pick = <X>(xs: readonly X[]) => xs[Math.floor(random() * xs.length)];
  const slot = pick(SLOTS);
  const pairs = F2L_CASES.map((c) => String((c.algs as Record<F2LSlot, string>)[slot])).filter((a) => lengthOf(a) <= EASY_PAIR);
  for (;;) {
    const way = `${pick(AUFS)} ${pick(pairs)} ${pick(AUFS)} ${pick(OLL_CASES).alg} ${pick(AUFS)} ${pick(PLL_CASES).alg} ${pick(AUFS)}`;
    const s = applyMoves(solvedState(), invert(toFaceTurns(way).moves));
    if (!checks.f2lSolved(s)) return unreframe(s, frame);
  }
}

/** What the edges on top show once the pair is in: a dot, a line, an L (`corner`), a cross (`all`) */
export type EdgeShape = "none" | "line" | "corner" | "all";
export function edgeShape({ stickers }: View): EdgeShape {
  const [back, left, right, front] = [1, 3, 5, 7].map((i) => stickers[i]).map((x) => x === "U");
  const n = [back, left, right, front].filter(Boolean).length;
  return n === 4 ? "all" : n === 0 ? "none" : (back && front) || (left && right) ? "line" : "corner";
}

export interface FlowTry {
  /** Turns until the pair was in, and until the OLL was done. */
  pairTurns: number;
  ollTurns: number;
  /** "OLL 33"; null: the pair left nothing to do. */
  oll: string | null;
  edges: EdgeShape;
  /** The longest stop until the OLL was under way; null: nothing to do. */
  waitMs: number | null;
  /** That stop came after a turn of the top. */
  afterTop?: true;
  /** The OLL was done as two algorithms. */
  twoSteps?: true;
}

/** Turns of the top alone settle nothing. */
const others = (moves: readonly string[], top: string) => moves.filter((m) => m[0] !== top).length;
/** Fewer turns than this are no algorithm. */
const ALGORITHM = 4;

/**
 * Whether these turns did the case as two algorithms: on the way there was a
 * last layer again, for an OLL one with its edges done, for a PLL one with
 * nothing but pieces to move. Many of the algorithms listed for a case go
 * through such a place: those count only with a stop there.
 * `states[i]`: after i turns, as held.
 */
export function inTwoSteps(kind: LastLayer, name: string, states: readonly State[], moves: readonly TimedMove[], frame: Frame): boolean {
  const top = frame.face.U;
  if (kind === "oll" && checks.topEdgesOriented(states[0])) return false;
  const names = moves.map((m) => m.move);
  const listed = sideDoneFrom(kind, name, names, frame) !== null;
  for (let i = 1; i < moves.length; i++) {
    const s = states[i];
    if (!checks.f2lSolved(s) || !(kind === "oll" ? checks.topEdgesOriented(s) : checks.topOriented(s))) continue;
    if (others(names.slice(0, i), top) < ALGORITHM || others(names.slice(i), top) < ALGORITHM) continue;
    if (!listed) return true;
    for (let j = i; j < moves.length; j++) {
      if (moves[j].at - moves[j - 1].at > FLOW_MS) return true;
      if (names[j][0] !== top) break;
    }
  }
  return false;
}

/** The states these turns go through, as held in `frame`, the start first. */
export function statesOf(start: State, moves: readonly string[], frame: Frame): State[] {
  let s = start;
  const out = [view(s, frame)];
  for (const m of moves) {
    for (const t of parseAlg(m)) s = applyMove(s, t);
    out.push(view(s, frame));
  }
  return out;
}

/** `moves` as the cube reports them, from `start` until all of the top has one colour; `frame`: how it is held (the front may be any side). Null: they do not end there. */
export function readFlow(start: State, moves: readonly TimedMove[], frame: Frame): FlowTry | null {
  const top = frame.face.U;
  const states = statesOf(start, moves.map((m) => m.move), frame);
  const pairTurns = states.findIndex((s) => checks.f2lSolved(s));
  const ollTurns = states.findIndex((s, i) => i >= pairTurns && checks.f2lSolved(s) && checks.topOriented(s));
  if (pairTurns < 0 || ollTurns < 0) return null;
  const edges = edgeShape(viewOf(applyMoves(start, moves.slice(0, pairTurns).map((m) => m.move).join(" ")), frame));
  if (pairTurns === ollTurns) return { pairTurns, ollTurns, oll: null, edges, waitMs: null };
  const oll = recognizeOll(states[pairTurns])?.id ?? null;
  const { waitMs, afterTop } = stopFrom(moves, pairTurns, ollTurns, top);
  const two = oll !== null && inTwoSteps("oll", oll, states.slice(pairTurns, ollTurns + 1), moves.slice(pairTurns, ollTurns), frame);
  return { pairTurns, ollTurns, oll, edges, waitMs, ...(afterTop && { afterTop: true as const }), ...(two && { twoSteps: true as const }) };
}

/** From where the corners of a PLL are: all solved, two neighbours to swap, or two across. */
export type CornerShape = "right" | "neighbours" | "diagonal";
const CORNERS: Partial<Record<string, CornerShape>> = { Ua: "right", Ub: "right", H: "right", Z: "right", E: "diagonal", V: "diagonal", Y: "diagonal", Na: "diagonal", Nb: "diagonal" };
export const cornersOf = (pll: string): CornerShape => CORNERS[pll] ?? "neighbours";

export interface PllFlowTry {
  /** Turns until the OLL was done, and until only the top was off. */
  ollTurns: number;
  pllTurns: number;
  oll: string;
  /** "T"; null: the OLL left nothing to do. */
  pll: string | null;
  waitMs: number | null;
  afterTop?: true;
  /** The PLL was done as two algorithms. */
  twoSteps?: true;
}

/** Any OLL, and any PLL after it. */
export function pllFlowCase(frame: Frame, random: () => number = Math.random): State {
  const pick = <X>(xs: readonly X[]) => xs[Math.floor(random() * xs.length)];
  const way = `${pick(AUFS)} ${pick(OLL_CASES).alg} ${pick(AUFS)} ${pick(PLL_CASES).alg} ${pick(AUFS)}`;
  return unreframe(applyMoves(solvedState(), invert(toFaceTurns(way).moves)), frame);
}

/** The longest stop from turn `from` until something else than the top was turned. */
function stopFrom(moves: readonly TimedMove[], from: number, to: number, top: string): { waitMs: number; afterTop: boolean } {
  let waitMs = 0;
  let afterTop = false;
  for (let i = from; i < to; i++) {
    const gap = i ? moves[i].at - moves[i - 1].at : 0;
    if (gap > waitMs) [waitMs, afterTop] = [gap, i > from];
    if (moves[i].move[0] !== top) break;
  }
  return { waitMs, afterTop };
}

/** The same from a last layer: until the cube is solved but for the top. Null: the turns do not end there. */
export function readPllFlow(start: State, moves: readonly TimedMove[], frame: Frame): PllFlowTry | null {
  const states = statesOf(start, moves.map((m) => m.move), frame);
  const oll = recognizeOll(states[0])?.id;
  const ollTurns = states.findIndex((s) => checks.f2lSolved(s) && checks.topOriented(s));
  if (!oll || ollTurns < 0) return null;
  const onlyTop = (s: State) => AUFS.some((u) => isSolved(view(u ? applyMoves(s, u) : s, FRAMES.find((f) => f.face.U === "U" && f.face.F === "F")!)));
  const pllTurns = states.findIndex((s, i) => i >= ollTurns && checks.f2lSolved(s) && checks.topOriented(s) && onlyTop(s));
  if (pllTurns < 0) return null;
  if (pllTurns === ollTurns) return { ollTurns, pllTurns, oll, pll: null, waitMs: null };
  const pll = recognizePll(states[ollTurns])?.id ?? null;
  const { waitMs, afterTop } = stopFrom(moves, ollTurns, pllTurns, frame.face.U);
  const two = pll !== null && inTwoSteps("pll", pll, states.slice(ollTurns, pllTurns + 1), moves.slice(ollTurns, pllTurns), frame);
  return { ollTurns, pllTurns, oll, pll, waitMs, ...(afterTop && { afterTop: true as const }), ...(two && { twoSteps: true as const }) };
}

/** What both have in common: one part, a stop, the next. */
export interface Seam {
  /** Turns of the first part. */
  first: number;
  stages: readonly ["f2l", "oll"] | readonly ["oll", "pll"];
  /** The case of the second; null: nothing to do. */
  name: string | null;
  waitMs: number | null;
  afterTop: boolean;
  twoSteps: boolean;
}
export const seamOf = (t: FlowTry | PllFlowTry): Seam => ({
  ...("pll" in t ? { first: t.ollTurns, stages: ["oll", "pll"] as const, name: t.pll } : { first: t.pairTurns, stages: ["f2l", "oll"] as const, name: t.oll }),
  waitMs: t.waitMs,
  afterTop: !!t.afterTop,
  twoSteps: !!t.twoSteps,
});

/** The one judgement of the exercise. Nothing to do after the pair says nothing about looking: it does not fail. */
export const flowPasses = (t: Pick<FlowTry, "waitMs">, maxMs: number): boolean => (t.waitMs ?? 0) <= maxMs;

/** A stretch of turning, or of standing still (`stage` null). */
export interface FlowPart {
  stage: "f2l" | "oll" | "pll" | null;
  from: number;
  to: number;
  /** The stop between the two. */
  theStop?: true;
}
/** One turn, for drawing: nobody knows when it began. */
const TURN_MS = 150;
/** The try as time, from its first turn. */
export function flowParts(t: Pick<Seam, "first" | "stages" | "waitMs">, moves: readonly { at: number }[]): FlowPart[] {
  const out: FlowPart[] = [];
  const zero = moves[0].at - TURN_MS;
  let named = false;
  moves.forEach((m, i) => {
    const to = m.at - zero;
    const prev = i ? moves[i - 1].at - zero : 0;
    const stage = t.stages[i < t.first ? 0 : 1];
    const still = i > 0 && to - prev > FLOW_MS;
    if (still) {
      const theStop = !named && stage === t.stages[1] && t.waitMs === to - prev;
      named ||= theStop;
      out.push({ stage: null, from: prev, to: to - TURN_MS, ...(theStop && { theStop: true as const }) });
    }
    const last = out.at(-1);
    if (last && last.stage === stage) last.to = to;
    else out.push({ stage, from: still ? to - TURN_MS : prev, to });
  });
  return out;
}

const ROUND = "FLBR";
/** Turns of the top before and after say nothing, not even next to a D (an algorithm that ends in D' U, turned without that U). */
const turnsOf = (groups: readonly Group[]): string => {
  const g = groups.map((x) => Object.keys(x.net).sort().map((f) => f + x.net[f]));
  const withoutTop = (i: number) => (g[i] = g[i].filter((t) => t[0] !== "U")).length === 0;
  while (g.length && withoutTop(0)) g.shift();
  while (g.length && withoutTop(g.length - 1)) g.pop();
  return g.map((x) => x.join("")).join(" ");
};
/** The turns of every listed algorithm from every side, and the side it is turned from: that of the user's own, else the easiest. `variants` keeps its list as long as the algorithms stay. */
interface Way {
  y: number;
  effort: number;
  own: boolean;
}
const ways = new WeakMap<object, Map<string, Way>>();
function waysOf(kind: LastLayer, name: string): Map<string, Way> {
  const list = variants(kind, name);
  let m = ways.get(list);
  if (!m) {
    ways.set(list, (m = new Map()));
    for (const v of list) {
      const effort = algEffort(v.alg);
      for (let y = 0; y < 4; y++) {
        const key = turnsOf(v.groups[y]);
        const had = m.get(key);
        const way: Way = { y, effort, own: v.isDefault };
        if (!had || (way.own !== had.own ? way.own : effort < had.effort)) m.set(key, way);
      }
    }
  }
  return m;
}
/**
 * From which side a case was done: the hold in which the turns are one of the
 * user's algorithms for it. That is the side it was seen from. Where two of
 * them are the same turns written for two sides, the one the user has chosen,
 * else the one that is easier to turn as written: nobody does a sledgehammer
 * with the back. Null: none of them. `frame`: a hold with the right colour on top.
 */
export function sideDoneFrom(kind: LastLayer, name: string, moves: readonly string[], frame: Frame): Frame | null {
  const best = waysOf(kind, name).get(turnsOf(reduceGroups(moves.map((m) => heldMove(m, frame)))));
  if (!best) return null;
  const front = frame.face[ROUND[best.y] as "F" | "L" | "B" | "R"];
  return FRAMES.find((f) => f.face.D === frame.face.D && f.face.F === front) ?? null;
}

/** Less than this share is no slowing down to speak of: a rule of thumb. */
const SLOWED = 1.15;
/** Whether the part before the stop got slower, the last ten tries against the ten before. `perTurn`: ms a turn in it, oldest first. */
export function gotSlower(perTurn: readonly number[]): boolean {
  const [before, now] = [perTurn.slice(-2 * RECENT, -RECENT), perTurn.slice(-RECENT)];
  if (before.length < MIN_COMPARE) return false;
  const c = compare(before, now);
  return c.after > c.before * SLOWED && clearly(c.change) === "worse";
}
