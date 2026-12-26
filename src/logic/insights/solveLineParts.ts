/**
 * A solve as the parts of a SolveLine (components/SolveLine): stage colours
 * where it turned, nothing where it waited (every gap over the turn
 * allowance), and the length of the one gap the takeaway is about.
 *
 * Pure.
 */

import type { SolveRecord } from "../../types/solve";
import { unitAt } from "./facts";
import type { Takeaway } from "./takeaway";
import { type SolveFacts, TURN_ALLOWANCE_MS } from "./types";

/** Of a long gap, this much at its end is the turn that ended it. */
const TURN_MS = 100;
/** The goal's own label is about this wide, as a share of the line: a gap label closer than this would sit on it. */
const LABEL_CLEAR = 0.1;

export interface LinePart {
  from: number;
  to: number;
  colour?: string;
  label?: string;
}

/** One scale for every solve of a level, so two lines compare; a much slower solve shrinks to fit. */
export const lineScale = (goalMs: number, timeMs: number): number => Math.max(goalMs * 1.35, timeMs * 1.04);

/** `shadesOf`: a unit group's two shades (the second one for every other pair). */
export function solveLineParts(
  rec: Pick<SolveRecord, "moves">,
  f: SolveFacts,
  shadesOf: (group: string) => readonly [string, string],
  gap: Pick<NonNullable<Takeaway["span"]>, "wait" | "toMove"> | null = null,
  clear: { goalMs: number; scaleMs: number } | null = null
): LinePart[] {
  const t: number[] = rec.moves.map((m) => m.relativeMs);
  const out: LinePart[] = [];
  let open: LinePart | null = null;
  for (let i = 0; i < t.length; i++) {
    const from = i > 0 ? t[i - 1] : 0;
    const u = unitAt(f.units, i);
    const shades = shadesOf(u?.group ?? "");
    const colour = shades[u?.group === "f2l" && Number(u.id.slice(-1)) % 2 === 0 ? 1 : 0];
    let start = from;
    if (t[i] - from > TURN_ALLOWANCE_MS) {
      start = t[i] - TURN_MS;
      const part: LinePart = { from, to: start };
      if (gap?.wait && gap.toMove === i) {
        const mid = (from + t[i]) / 2;
        if (!clear || Math.abs(mid - clear.goalMs) / clear.scaleMs > LABEL_CLEAR) part.label = `${((t[i] - from) / 1000).toFixed(1)} s`;
      }
      out.push(part);
      open = null;
    }
    if (open && open.colour === colour) open.to = t[i];
    else if (t[i] > start || out.length === 0) out.push((open = { from: start, to: Math.max(t[i], start), colour }));
  }
  return out;
}
