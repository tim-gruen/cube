/**
 * The colour on the bottom, for pages besides Steps: the one chosen there
 * (`nact_trainers`, logic/crossTraining/settings), so it is set once. And how
 * a scramble is held: as one solves, so that a session never turns the cube
 * over, or white on top as in competition.
 */

import type { Face, Frame } from "@wodzik/cubecore/core";
import type { StoredBlock } from "../logic/coach/types";
import { type GripChoice, scrambleFrame } from "../logic/crossTraining/grip";
import { DEFAULT_BOTTOM, type Family, frameForBottom } from "../logic/trainerCatalog";

const KEY = "nact_trainers";

function saved(): { bottom?: Partial<Record<Family, Face>>; grip?: unknown } {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

export function bottomColour(family: Family): Face {
  const face = saved().bottom?.[family];
  return face && "URFDLB".includes(face) ? face : DEFAULT_BOTTOM[family];
}

export function setBottomColour(family: Family, face: Face): void {
  const s = saved();
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, bottom: { ...s.bottom, [family]: face } }));
  } catch {
    // full: it holds for this visit only
  }
}

export const gripChoice = (): GripChoice => (saved().grip === "standard" ? "standard" : "solve");
export function setGripChoice(grip: GripChoice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...saved(), grip }));
  } catch {
    // full: it holds for this visit only
  }
}

/** How the cross is held to solve, and how the scramble of a solve is held. */
export const solveHold = (): Frame => frameForBottom(bottomColour("cross"));
export const scrambleHold = (): Frame => scrambleFrame(gripChoice(), solveHold());

/** How the first thing a block of the coach asks for is held. */
export function holdOfBlock({ spec }: Pick<StoredBlock, "spec">): Frame {
  if (spec.type === "solves") return scrambleHold();
  if (spec.type.startsWith("cross") && "bottom" in spec) return scrambleFrame(gripChoice(), frameForBottom(spec.bottom as Face));
  if ("bottom" in spec && typeof spec.bottom === "string") return frameForBottom(spec.bottom as Face);
  return frameForBottom(bottomColour(spec.type === "lookahead" ? "cross" : spec.type === "f2l" || spec.type === "f2l-cases" ? "f2l" : "ll"));
}
