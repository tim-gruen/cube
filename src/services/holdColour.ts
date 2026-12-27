/**
 * The colour on the bottom, for pages besides Steps: the one chosen there
 * (`nact_trainers`, logic/crossTraining/settings), so it is set once. And how
 * a scramble is held. Nothing chosen: white on top, as scrambles are written,
 * when solving freely; as one solves in a session of the coach, which so never
 * turns the cube over. Chosen ("Hold it to scramble"), it is so everywhere.
 */

import type { Face, Frame } from "@wodzik/cubecore/core";
import type { StoredBlock } from "../logic/coach/types";
import { type GripChoice, scrambleFrame } from "../logic/crossTraining/grip";
import { DEFAULT_BOTTOM, type Family, frameForBottom } from "../logic/trainerCatalog";

const KEY = "nact_trainers";

function saved(): { bottom?: Partial<Record<Family, Face>>; grip?: unknown; gripChosen?: unknown } {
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

/** null: never chosen. "solve" was also written out with every other setting, so alone it says nothing. */
export function gripChoice(): GripChoice | null {
  const { grip, gripChosen } = saved();
  return grip === "standard" ? "standard" : grip === "solve" && gripChosen === true ? "solve" : null;
}
export function setGripChoice(grip: GripChoice | null): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...saved(), grip: grip ?? "solve", gripChosen: grip !== null }));
  } catch {
    // full: it holds for this visit only
  }
}

/** How the cross is held to solve, and how the scramble of a solve is held. */
export const solveHold = (): Frame => frameForBottom(bottomColour("cross"));
export const usualGrip = (inSession: boolean): GripChoice => (inSession ? "solve" : "standard");
export const scrambleHold = (inSession: boolean, choice = gripChoice()): Frame => scrambleFrame(choice ?? usualGrip(inSession), solveHold());

/** How the first thing a block of the coach asks for is held. */
export function holdOfBlock({ spec }: Pick<StoredBlock, "spec">): Frame {
  if (spec.type === "solves") return scrambleHold(true);
  if (spec.type.startsWith("cross") && "bottom" in spec) return scrambleFrame(gripChoice() ?? "solve", frameForBottom(spec.bottom as Face));
  if ("bottom" in spec && typeof spec.bottom === "string") return frameForBottom(spec.bottom as Face);
  return frameForBottom(bottomColour(spec.type === "lookahead" ? "cross" : spec.type === "f2l" || spec.type === "f2l-cases" ? "f2l" : "ll"));
}
