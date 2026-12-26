/**
 * The moments a way through a replay may land on (analysis/AnalysisLine):
 * right after a move is done, never inside a turn's animation.
 *
 * The stops come from the replay's own items (solveRotations.playbackItems),
 * so each is a position the player can show: a run the replay merged (U U →
 * U2) is ONE stop, done once its last raw move is; a rotation is no stop.
 *
 * Two times per stop: `ms`, the raw time of its last move (record.moves —
 * where the timeline draws it), and `playerMs`, when the replay has it done
 * (cube-player: a move's animation ENDS at its time; a merged item plays at
 * its first move's). Seeking the replay to either shows the same position.
 *
 * Pure.
 */

import type { DisplayItem } from "./solveRotations";

export interface TurnStop {
  /** Raw ms (record.moves[last].relativeMs): the timeline's position. */
  ms: number;
  /** When the replay has it done (its item's time). */
  playerMs: number;
  /** Raw move range (record.moves indices); the start: −1. */
  first: number;
  last: number;
  /** As shown ("U2", "R'"); the start: "". */
  label: string;
}

/** The start (nothing turned yet), then one stop per shown move — rotations are not stops. */
export function turnStops(items: readonly DisplayItem[], rawMs: (rawIndex: number) => number | undefined): TurnStop[] {
  const out: TurnStop[] = [{ ms: 0, playerMs: 0, first: -1, last: -1, label: "" }];
  for (const it of items) {
    if (it.rotation) continue;
    const playerMs = Math.max(0, it.t);
    out.push({ ms: Math.max(playerMs, rawMs(it.last) ?? playerMs), playerMs, first: it.first, last: it.last, label: it.move });
  }
  return out;
}

/** The stop showing raw move `raw` done (the last one starting at or before it); the start for −1. */
export function stopOfRaw(stops: readonly TurnStop[], raw: number): number {
  let k = 0;
  stops.forEach((s, i) => {
    if (s.first <= raw) k = i;
  });
  return k;
}
