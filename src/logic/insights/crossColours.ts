/**
 * The cross colours the user actually solves on — the Analyze page's
 * default for its cross colour option, from the newest CFOP solves' cross
 * face (the `detail` of their `cross` boundary): only U → "white"; only U
 * and / or D → "whiteYellow"; anything else, or no solves → "all".
 *
 * Pure.
 */

import type { SolveRecord } from "../../types/solve";

export type CrossColours = "white" | "whiteYellow" | "all";

/** Solves looked at (newest). */
const LOOK_AT = 50;

export function defaultCrossColours(solves: readonly Pick<SolveRecord, "method" | "endedAt" | "cfop">[]): CrossColours {
  const faces = [...solves]
    .filter((s) => s.method === "CFOP")
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, LOOK_AT)
    .map((s) => s.cfop?.find((b) => b.stage === "cross")?.detail)
    .filter((d): d is string => !!d);
  if (!faces.length) return "all";
  if (faces.every((f) => f === "U")) return "white";
  if (faces.every((f) => f === "U" || f === "D")) return "whiteYellow";
  return "all";
}
