/**
 * The colour on the bottom, for pages besides Steps: the one chosen there
 * (`nact_trainers`, logic/crossTraining/settings), so it is set once.
 */

import type { Face } from "@wodzik/cubecore/core";
import { DEFAULT_BOTTOM, type Family } from "../logic/trainerCatalog";

const KEY = "nact_trainers";

function saved(): { bottom?: Partial<Record<Family, Face>> } {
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
