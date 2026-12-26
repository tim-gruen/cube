/**
 * What the turns of an attempt say about its execution: how long it took,
 * and where it stopped.
 *
 * A smart cube reports a turn when it is finished, so a "stop" is the time
 * between two finished turns. It includes the turn itself (0.1 to 0.2 s when
 * flowing), so it is a pause, never pure thinking: a regrip looks the same.
 */

import type { MoveRecord } from "../../types/session";
import { collapseRun } from "../moveReduction";

type Turn = Pick<MoveRecord, "move" | "timestamp">;

export interface Pause {
  ms: number;
  /** Index into the raw turns of the turn that ended the wait. */
  raw: number;
  /** The written move (1-based, half turns counted once) the wait came before. */
  beforeMove: number;
  /** The wait was between the two quarters of that move. */
  inside: boolean;
}

/** Written moves as runs of raw turns, like collapseIdenticalMoves counts them. */
export function moveSpans(moves: readonly Pick<Turn, "move">[]): { first: number; last: number }[] {
  const spans: { first: number; last: number }[] = [];
  for (let first = 0; first < moves.length; ) {
    let end = first + 1;
    while (end < moves.length && moves[end].move === moves[first].move) end++;
    if (collapseRun(moves[first].move, end - first)) spans.push({ first, last: end - 1 });
    first = end;
  }
  return spans;
}

export function longestPause(moves: readonly Turn[]): Pause | null {
  let raw = -1;
  let ms = -1;
  for (let i = 1; i < moves.length; i++) {
    const gap = moves[i].timestamp - moves[i - 1].timestamp;
    if (gap > ms) [ms, raw] = [gap, i];
  }
  if (raw < 0) return null;
  const spans = moveSpans(moves);
  const at = spans.findIndex((s) => s.last >= raw);
  const index = at < 0 ? spans.length - 1 : at;
  return { ms: Math.max(0, ms), raw, beforeMove: index + 1, inside: index >= 0 && raw > spans[index]?.first };
}

export interface Timing {
  planMs?: number;
  execMs: number;
  longestPauseMs: number;
}

/** `readyAt`: when the case was there to look at (last scramble turn, or shown on screen). */
export function timing(moves: readonly Turn[], readyAt: number | null): Timing {
  const first = moves[0]?.timestamp ?? 0;
  const last = moves.at(-1)?.timestamp ?? first;
  return {
    ...(readyAt !== null && moves.length ? { planMs: Math.max(0, first - readyAt) } : {}),
    execMs: Math.max(0, last - first),
    longestPauseMs: longestPause(moves)?.ms ?? 0,
  };
}

/** How long one flowing turn is drawn: its real length is not measured, only its end. */
export const TURN_MS = 140;
/** Between two turns up to here is flow, not waiting. */
const FLOW_MS = 280;

export interface LinePart {
  from: number;
  to: number;
  turning: boolean;
  label?: string;
}

/**
 * The attempt as a strip of time for SolveLine: flowing turns run together,
 * anything longer is a gap. Only the longest gap carries its length, and only
 * when it is one worth talking about (`labelFromMs`).
 */
export function lineParts(moves: readonly Turn[], labelFromMs: number): LinePart[] {
  if (!moves.length) return [];
  const t0 = moves[0].timestamp - TURN_MS;
  const longest = longestPause(moves);
  const parts: LinePart[] = [{ from: 0, to: TURN_MS, turning: true }];
  for (let i = 1; i < moves.length; i++) {
    const from = moves[i - 1].timestamp - t0;
    const to = moves[i].timestamp - t0;
    if (to - from <= FLOW_MS) {
      parts.at(-1)!.to = to;
      continue;
    }
    const label = longest?.raw === i && longest.ms >= labelFromMs ? `${(longest.ms / 1000).toFixed(1)} s` : undefined;
    parts.push({ from, to: to - TURN_MS, turning: false, ...(label ? { label } : {}) }, { from: to - TURN_MS, to, turning: true });
  }
  return parts;
}
