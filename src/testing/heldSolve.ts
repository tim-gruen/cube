/**
 * A made-up solve from what is turned, written as it is held: turns of the
 * whole cube among it become recorded rotations. White on top at the start,
 * the cross on the bottom. DEV ONLY: nothing in the app imports it.
 */

import { formatAlg, toFaceTurns } from "@wodzik/cubecore/core";
import type { SolveRecord } from "../types/solve";
import { recordOf } from "./madeSolve";

/** `parts`: the cross, the pairs, OLL and PLL, one after the other; no two-layer turns or slices when `gyro`. */
export function heldSolveOf(id: string, parts: readonly string[], { gyro = true, endedAt = 1_760_000_000_000, sessionId = "s" } = {}): SolveRecord {
  const tokens = parts.join(" ").replace(/[()]/g, " ").split(/\s+/).filter(Boolean);
  const moves = formatAlg(toFaceTurns(tokens.join(" ")).moves).split(" ").filter(Boolean);
  const timed = moves.map((move, i) => ({ move, relativeMs: (i + 1) * 200 }));
  const record = recordOf({ id, sessionId, timed, endedAt, moveCount: timed.length });
  if (!gyro) return record;
  const rotations: NonNullable<SolveRecord["rotations"]> = [];
  let made = 0;
  for (const t of tokens) {
    if (/^[xyz]/.test(t)) rotations.push({ after: made, move: t, t: made * 200 + 100 });
    else made++;
  }
  return { ...record, startRotation: "", rotations };
}
