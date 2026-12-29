/**
 * When two stretches of turns are the same algorithm.
 *
 * Compared are the turns of the sides against the cube's core, which is what a
 * cube reports and what does not depend on how it was held or how the
 * algorithm is written: "r U R'" and "L x U R'" are the same turns, a slice is
 * two sides. Taken out is what is no part of an algorithm:
 *   - a turn made and taken back, two quarters for a half, two opposite sides
 *     in either order (insights/algCompare `reduceGroups`);
 *   - turns of the top before and after it;
 *   - the angle: a last layer algorithm from behind is the same algorithm, so
 *     of its four readings around the vertical one stands for all (`llKey`).
 *     A pair is always read with its slot at the front right (`pairKey`): the
 *     same turns from another place, and how it was held is asked elsewhere.
 * Two algorithms that merely do the same to the cube stay two.
 *
 * Pure.
 */

import { formatAlg, toFaceTurns } from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { type Group, reduceGroups } from "../insights/algCompare";
import { tokensOf } from "../algDrill/turns";

const SUFFIX = ["", "", "2", "'"];
/** Letters after the cube is turned by y. */
const Y: Record<string, string> = { F: "R", R: "B", B: "L", L: "F", U: "U", D: "D" };
/** How many y bring a slot to the front right. */
const TO_FR: Record<F2LSlot, number> = { FR: 0, FL: 1, BL: 2, BR: 3 };

/** The turns of an algorithm without what is no part of it. */
export function turnGroups(moves: readonly string[]): Group[] {
  const gs = reduceGroups(moves);
  for (const end of [0, -1] as const) {
    const g = gs.at(end);
    if (g?.axis !== 0 || g.net.U === undefined) continue;
    const { U: _, ...net } = g.net;
    if (Object.keys(net).length) gs[end === 0 ? 0 : gs.length - 1] = { ...g, net };
    else if (end === 0) gs.shift();
    else gs.pop();
  }
  return gs;
}

function textOf(gs: readonly Group[], y: number): string {
  return gs
    .map((g) =>
      Object.entries(g.net)
        .map(([f, n]) => {
          for (let k = 0; k < y; k++) f = Y[f];
          return f + SUFFIX[n];
        })
        .sort()
        .join(" ")
    )
    .join(" ");
}

/** `moves`: turns of the sides, lettered with the cross down from any side. "": only turns of the top. */
export function llKey(moves: readonly string[]): string {
  const gs = turnGroups(moves);
  return [0, 1, 2, 3].map((y) => textOf(gs, y)).sort()[0];
}
/** `slot`: where the pair goes in the same letters. */
export const pairKey = (moves: readonly string[], slot: F2LSlot): string => textOf(turnGroups(moves), TO_FR[slot]);

/** Turns in a key: a half turn is one. */
export const turnsIn = (key: string): number => (key ? key.split(" ").length : 0);

/** A written algorithm as turns of the sides; null: something in it is no turn. */
export function sideTurns(alg: string): string[] | null {
  try {
    return formatAlg(toFaceTurns(tokensOf(alg).join(" ")).moves).split(" ").filter(Boolean);
  } catch {
    return null;
  }
}
/** The key of a written algorithm for this slot, or for the last layer. */
export function keyOfAlg(alg: string, slot?: F2LSlot): string | null {
  const id = `${slot ?? ""}|${alg}`;
  let key = keys.get(id);
  if (key === undefined) {
    const moves = sideTurns(alg);
    key = moves && (slot ? pairKey(moves, slot) : llKey(moves));
    if (keys.size >= KEPT) keys.clear();
    keys.set(id, key);
  }
  return key;
}
/** The sets have 6,000 algorithms, asked for again after every solve. */
const keys = new Map<string, string | null>();
const KEPT = 20_000;
