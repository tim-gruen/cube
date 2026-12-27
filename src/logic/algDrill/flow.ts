/**
 * "From the last pair to the end": the last pair, the OLL and the PLL as one
 * stretch. What it trains is not in any of the three: the eyes go to the top
 * while the pair still goes in, and to the sides while the OLL ends.
 *
 * What is read from the turns: the stop before each of the two algorithms, and
 * where in it the stop was. A stop after a turn of the top is told apart: the
 * hands had begun before the eyes were done, which is another habit than
 * looking late.
 *
 * Where the drill comes from: Zemdegs' "last pair and OLL in one look", the
 * edges alone as the easy form of it (docs/coach/10-last-layer.md).
 *
 * Pure.
 */

import { FRAMES, type Frame, type State, applyMove, applyMoves, checks, invert, isSolved, parseAlg, solvedState, toFaceTurns, unreframe, view } from "@wodzik/cubecore/core";
import { F2L_CASES, type F2LSlot, OLL_CASES, PLL_CASES, recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { algEffort } from "../crossCoach/algEffort";
import { type Group, reduceGroups, variants } from "../insights/algCompare";
import type { LastLayer } from "./alikes";
import { heldMove } from "./hold";
import { FLOW_MS } from "./lastTurn";
import type { TimedMove } from "./turns";

const AUFS = ["", "U", "U2", "U'"] as const;
const SLOTS: readonly F2LSlot[] = ["FR", "FL", "BR", "BL"];
/** A pair to put in without thinking: the eyes have something else to do. Turns of its algorithm. */
const EASY_PAIR = 8;

const lengthOf = (alg: string) => alg.split(/\s+/).filter((t) => t && !/^[xyz]/.test(t)).length;

/** Cross and three pairs done; an easy last pair in any slot, any OLL and PLL after it. */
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

/** The stop before an algorithm, and how it was done. */
export interface FlowStep {
  /** "OLL 33", "T"; null: there was nothing to do. */
  name: string | null;
  /** The longest stop until the algorithm was under way; null: nothing to do. */
  waitMs: number | null;
  /** That stop came after a turn of the top. */
  afterTop?: true;
  /** Done as two algorithms. */
  twoSteps?: true;
}
export interface FlowTry {
  /** Turns until the pair was in, until the OLL was done, until only the top was off. */
  pairTurns: number;
  ollTurns: number;
  pllTurns: number;
  oll: FlowStep;
  pll: FlowStep;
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

const onlyTop = (s: State) => checks.f2lSolved(s) && AUFS.some((u) => isSolved(u ? applyMoves(s, u) : s));

/** `moves` as the cube reports them, from `start` to solved; `frame`: how it is held (the front may be any side). Null: they do not end solved. */
export function readFlow(start: State, moves: readonly TimedMove[], frame: Frame): FlowTry | null {
  const top = frame.face.U;
  const names = moves.map((m) => m.move);
  const states = statesOf(start, names, frame);
  if (!isSolved(states[states.length - 1])) return null;
  const from = (at: number, is: (s: State) => boolean) => {
    let i = at;
    while (!is(states[i])) i++;
    return i;
  };
  const pairTurns = from(0, checks.f2lSolved);
  const ollTurns = from(pairTurns, (s) => checks.f2lSolved(s) && checks.topOriented(s));
  const pllTurns = from(ollTurns, onlyTop);
  const step = (kind: LastLayer, a: number, b: number): FlowStep => {
    if (a === b) return { name: null, waitMs: null };
    const kase = (kind === "oll" ? recognizeOll : recognizePll)(states[a]);
    let waitMs = 0;
    let afterTop = false;
    for (let i = a; i < b; i++) {
      const gap = i ? moves[i].at - moves[i - 1].at : 0;
      if (gap > waitMs) [waitMs, afterTop] = [gap, i > a];
      if (moves[i].move[0] !== top) break;
    }
    const two = !!kase && inTwoSteps(kind, kase.id, states.slice(a, b + 1), moves.slice(a, b), frame);
    return { name: kase?.id ?? null, waitMs, ...(afterTop && { afterTop: true as const }), ...(two && { twoSteps: true as const }) };
  };
  return { pairTurns, ollTurns, pllTurns, oll: step("oll", pairTurns, ollTurns), pll: step("pll", ollTurns, pllTurns) };
}

/** The longer of the two stops; null: neither had anything to do. */
export function longestStop(t: FlowTry): { kind: LastLayer; ms: number } | null {
  const both = (["oll", "pll"] as const).flatMap((kind) => (t[kind].waitMs === null ? [] : [{ kind, ms: t[kind].waitMs! }]));
  return both.sort((a, b) => b.ms - a.ms)[0] ?? null;
}

/** A stretch of turning of one stage, or of standing still. */
export interface FlowPart {
  stage: "f2l" | "oll" | "pll" | "auf" | null;
  from: number;
  to: number;
  /** The stop before this algorithm that the reading names. */
  before?: LastLayer;
}
/** One turn, for drawing: nobody knows when it began. */
const TURN_MS = 150;
/** The try as time, from its first turn. */
export function flowParts(t: FlowTry, moves: readonly { at: number }[]): FlowPart[] {
  const stageAt = (i: number) => (i < t.pairTurns ? "f2l" : i < t.ollTurns ? "oll" : i < t.pllTurns ? "pll" : "auf");
  const out: FlowPart[] = [];
  const zero = moves[0].at - TURN_MS;
  moves.forEach((m, i) => {
    const to = m.at - zero;
    const prev = i ? moves[i - 1].at - zero : 0;
    const stage = stageAt(i);
    const still = i > 0 && to - prev > FLOW_MS;
    if (still) {
      const before = (["oll", "pll"] as const).find((k) => stage === k && t[k].waitMs === moves[i].at - moves[i - 1].at && !out.some((p) => p.before === k));
      out.push({ stage: null, from: prev, to: to - TURN_MS, ...(before && { before }) });
    }
    const last = out.at(-1);
    if (last && last.stage === stage) last.to = to;
    else out.push({ stage, from: still ? to - TURN_MS : prev, to });
  });
  return out;
}

const ROUND = "FLBR";
const turnsOf = (groups: readonly Group[]): string => {
  const g = groups.map((x) => Object.keys(x.net).sort().map((f) => f + x.net[f]).join(""));
  while (g[0]?.[0] === "U" && g[0].length === 2) g.shift();
  while (g.at(-1)?.[0] === "U" && g.at(-1)!.length === 2) g.pop();
  return g.join(" ");
};
/**
 * From which side a case was done: the hold in which the turns are one of the
 * user's algorithms for it. That is the side it was seen from. Where two of
 * them are the same turns written for two sides, the one that is easier to
 * turn as written: nobody does a sledgehammer with the back. Null: none of
 * them. `frame`: a hold with the right colour on top.
 */
export function sideDoneFrom(kind: LastLayer, name: string, moves: readonly string[], frame: Frame): Frame | null {
  const done = turnsOf(reduceGroups(moves.map((m) => heldMove(m, frame))));
  let best: { y: number; effort: number } | null = null;
  for (const v of variants(kind, name))
    for (let y = 0; y < 4; y++) {
      if (turnsOf(v.groups[y]) !== done) continue;
      const effort = algEffort(v.alg);
      if (!best || effort < best.effort) best = { y, effort };
    }
  if (!best) return null;
  const front = frame.face[ROUND[best.y] as "F" | "L" | "B" | "R"];
  return FRAMES.find((f) => f.face.D === frame.face.D && f.face.F === front) ?? null;
}
