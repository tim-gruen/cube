/**
 * A slot as the solver sees it. The cross frame names slots by the colours
 * beside them (green is always in front there); whoever turns the whole cube
 * has another slot at the back. Only the gyroscope knows, and only while the
 * cross is down in what it says: else its zero is off, and nothing is known.
 *
 * Pure.
 */

import type { Face, Frame } from "@wodzik/cubecore/core";
import type { PairSlot } from "../lookahead/turns";

export function heldSlot(slot: PairSlot, cross: Frame, held: Frame): PairSlot | null {
  if (held.face.D !== cross.face.D) return null;
  const sides = [...slot].map((c) => cross.face[c as Face]);
  const back = sides.includes(held.face.B);
  const left = sides.includes(held.face.L);
  return `${back ? "B" : "F"}${left ? "L" : "R"}` as PairSlot;
}

/** Letters with the cross down as they were in the hands. */
export function heldTokens(tokens: readonly string[], cross: Frame, held: Frame): string[] {
  const letter = new Map((Object.keys(held.face) as Face[]).map((f) => [held.face[f], f]));
  return tokens.map((t) => letter.get(cross.face[t[0] as Face])! + t.slice(1));
}

export const SLOT_WORDS: Record<PairSlot, string> = { FR: "front right", FL: "front left", BR: "back right", BL: "back left" };
