/**
 * A cross solution cut into the pieces a human plans it by: which edges come
 * in, and when.
 *
 * An edge is in for good after the last turn, other than of the bottom
 * itself, that moves it. From then on it only rides along with D turns, so
 * all edges that are in are right relative to each other even when none
 * stands at its own centre yet: that is how people build a cross. A D turn
 * left at the end is a step of its own.
 *
 * One turn fills one place, but two opposite sides turned together (R L')
 * are one action, so edges they bring in share a step. An edge that was already
 * right, is moved out of the way and returns is said to come "back in".
 */

import type { Frame } from "@wodzik/cubecore/core";
import { BOTTOM_COLOURS } from "../trainerCatalog";
import { CROSS_SIDES, type CrossState, D, EDGES, bottomOffset, faceOf, isOpposite, turn } from "./crossModel";
import type { SolutionStep } from "./types";

export const colourName = (face: string): string => BOTTOM_COLOURS.find(([f]) => f === face)![1].toLowerCase();
/** The colours of the four cross edges ("white-red"), in crossModel's order, for a cube held in `frame`. */
export const edgeNames = (frame: Frame): string[] => CROSS_SIDES.map((side) => `${colourName(frame.face.D)}-${colourName(frame.face[side])}`);

export interface EdgeStep {
  from: number;
  to: number;
  /** Edges in for good with this step's last move or two opposite ones (empty: the final alignment, or a tail that gets nothing in). */
  arrive: number[];
  /** Those of `arrive` that had been right before and were moved out on the way. */
  returned: number[];
  /** Edges right before this step and not after it; they return in a later one. */
  out: number[];
  /** First step only: edges that were on the bottom from the start and are never taken out. */
  already: number[];
  /** Everything that is in stands at its own centre afterwards. */
  aligned: boolean;
}

/**
 * The steps of `moves` from `start`. For moves that do not finish the cross
 * (an attempt given up), only the edges home at the end count as in.
 */
export function edgeSteps(start: CrossState, moves: readonly number[]): EdgeStep[] {
  if (!moves.length) return [];
  const states = [start];
  for (const m of moves) states.push(turn(states[states.length - 1], m));
  const end = states[moves.length];
  // The number of moves after which each edge is in for good (0: it already was; Infinity: never).
  const inAfter = EDGES.map((e) => {
    if (bottomOffset(end, e) !== 0) return Infinity;
    for (let i = moves.length; i > 0; i--) if (faceOf(moves[i - 1]) !== D && states[i][e] !== states[i - 1][e]) return i;
    return 0;
  });
  /** How far the edges that are in are from their centres after `i` moves; null when none is in. */
  const lineAt = (i: number) => {
    const settled = EDGES.find((e) => inAfter[e] <= i);
    return settled === undefined ? null : bottomOffset(states[i], settled);
  };
  const placedAt = (i: number) => EDGES.map((e) => bottomOffset(states[i], e) === (lineAt(i) ?? 0));

  const arrivals = [...new Set(inAfter.filter((i) => i > 0 && i !== Infinity))].sort((a, b) => a - b);
  const ends = arrivals.filter((i) => !(arrivals.includes(i + 1) && isOpposite(moves[i - 1], moves[i])));
  if (ends[ends.length - 1] !== moves.length) ends.push(moves.length);
  const wasPlaced = [false, false, false, false];
  return ends.map((to, k) => {
    const from = k ? ends[k - 1] : 0;
    const before = placedAt(from);
    const after = placedAt(to);
    before.forEach((p, e) => (wasPlaced[e] ||= p));
    const arrive = EDGES.filter((e) => inAfter[e] > from && inAfter[e] <= to);
    return {
      from,
      to,
      arrive,
      returned: arrive.filter((e) => wasPlaced[e]),
      out: EDGES.filter((e) => before[e] && !after[e]),
      already: k ? [] : EDGES.filter((e) => inAfter[e] === 0),
      aligned: lineAt(to) === 0,
    };
  });
}

/** "white-red", "white-red and white-blue", "white-red, white-blue and white-green". */
export const listed = (names: readonly string[]): string => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function stepLabel(step: EdgeStep, names: readonly string[]): string {
  const of = (edges: readonly number[]) => listed(edges.map((e) => names[e]));
  const parts: string[] = [];
  const fresh = step.arrive.filter((e) => !step.returned.includes(e));
  if (fresh.length) parts.push(`${of(fresh)}${step.arrive.length === 1 ? " edge" : ""} in`);
  if (step.returned.length) parts.push(`${of(step.returned)} back in`);
  if (!step.arrive.length) parts.push(step.aligned ? "cross lined up with the centres" : "no edge in");
  if (step.out.length) parts.push(`${of(step.out)} out for now`);
  if (step.arrive.length && !step.aligned) parts.push("still to be aligned");
  return capital(parts.join(", ")) + (step.already.length && step.arrive.length ? ` (${of(step.already)} already on the bottom)` : "");
}

/** `edgeSteps` in words, with the colours of a cube held in `frame`. */
export function solutionSteps(start: CrossState, moves: readonly number[], frame: Frame): SolutionStep[] {
  const names = edgeNames(frame);
  return edgeSteps(start, moves).map((s) => ({ from: s.from, to: s.to, label: stepLabel(s, names) }));
}
