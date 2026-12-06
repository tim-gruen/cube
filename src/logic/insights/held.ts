/**
 * Move letters as the user held the cube (addendum 1.2, UX review M3).
 *
 * The recorded moves keep the cube's own faces: with the white cross on the
 * bottom, a white-top cube reports every top-layer turn of F2L as a `D`. In
 * every text the analysis shows, a move is lettered for the hold with the
 * cross face down (`frameForBottom(crossFace)`: the cross on D, the last
 * layer on U) — unless the solve recorded rotations (gyroscope), whose own
 * held tokens win.
 *
 * Facts compare faces with the raw letters; only texts and the algorithm
 * comparison (algCompare.ts) use held letters.
 *
 * Pure.
 */

import type { Face, Frame } from "@wodzik/cubecore/core";
import type { StageBoundary } from "../stageDetection/types";
import { frameForBottom } from "../trainerCatalog";
import type { SolveRecord } from "../../types/solve";

const FACES = new Set(["U", "D", "R", "L", "F", "B"]);

/** A face as the cube was held in `frame` (the canonical letter of a physical face); the same body as solveCases' own. */
export function heldLetter(frame: Frame, move: string): string {
  const canonical = (Object.keys(frame.face) as Face[]).find((f) => frame.face[f] === move[0]);
  return canonical ? canonical + move.slice(1) : move;
}

/** Inverse of heldLetter: a held move's PHYSICAL face (what the cube, and so the replay, turns). */
export function physicalLetter(frame: Frame, move: string): string {
  const physical = frame.face[move[0] as Face];
  return physical ? physical + move.slice(1) : move;
}

/** A held-letter sequence as physical moves ("L' U L" with white down → the faces the cube reports). */
export const physicalAlg = (frame: Frame, alg: string): string =>
  alg
    .split(/\s+/)
    .filter(Boolean)
    .map((m) => physicalLetter(frame, m))
    .join(" ");

const frames = new Map<Face, Frame>();
/** The frame with this face down (cached). */
export function crossDownFrame(crossFace: Face): Frame {
  let f = frames.get(crossFace);
  if (!f) {
    f = frameForBottom(crossFace);
    frames.set(crossFace, f);
  }
  return f;
}

/** The cross face of CFOP boundaries (the cross boundary's detail), if it names a face. */
export function crossFaceOf(boundaries: readonly StageBoundary[]): Face | null {
  const d = boundaries.find((b) => b.stage === "cross")?.detail;
  return d && FACES.has(d) ? (d as Face) : null;
}

/**
 * The name of raw move `i` in texts. `heldNames`: the move list's own names
 * when rotations were recorded (index → token); else the move lettered with
 * the cross on the bottom; else the raw move.
 */
export function heldName(
  rec: Pick<SolveRecord, "moves">,
  boundaries: readonly StageBoundary[],
  heldNames?: ReadonlyMap<number, string> | null
): (rawIndex: number) => string {
  if (heldNames && heldNames.size) return (i) => heldNames.get(i) ?? rec.moves[i]?.move ?? "";
  const face = crossFaceOf(boundaries);
  if (!face) return (i) => rec.moves[i]?.move ?? "";
  const frame = crossDownFrame(face);
  return (i) => {
    const m = rec.moves[i]?.move;
    return m ? heldLetter(frame, m) : "";
  };
}
