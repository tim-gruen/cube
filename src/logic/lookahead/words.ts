/**
 * What the drill says after a try: one line, passed or not, and at most one
 * more with what the cube shows about it. "You stopped", never "you did not
 * look ahead": a gap is all the cube can see.
 *
 * Pure.
 */

import type { SolveLinePart } from "../../components/SolveLine";
import type { PaceState } from "./pace";
import type { PairGap, Verdict } from "./judge";

const s1 = (ms: number) => (ms / 1000).toFixed(1);
/** With its unit, never on two lines. */
export const sec = (ms: number) => `${s1(ms)}\u00a0s`;
export const pairName = (pair: number) => ["first", "second", "third", "last"][pair - 1];

export function headline(v: Verdict, usualTurns: number): string {
  if (v.passed) return `Passed, no stop in ${sec(v.timeMs)}`;
  if (v.why === "stop") return `Not passed, you stopped ${sec(v.worst!.waitMs)} before the ${pairName(v.worst!.pair)} pair`;
  if (v.why === "turns") return `Not passed, ${v.turns} turns where you usually need ${usualTurns}`;
  return `Not passed, ${sec(v.timeMs - v.limitMs)} slower than the beat`;
}

const HIDDEN: Record<NonNullable<PairGap["hidden"]>, string> = {
  both: "Both its pieces were in the back left slot, where you cannot see them.",
  corner: "Its corner was in the back left slot, where you cannot see it.",
  edge: "Its edge was in the back left slot, where you cannot see it.",
};
/** What the cube shows about the stop; null: nothing for sure. */
export function reason(v: Verdict): string | null {
  if (v.why !== "stop") return null;
  if (v.worst!.hidden) return HIDDEN[v.worst!.hidden];
  if (v.worst!.rotationMs >= 100) return `You turned the whole cube there. The ${sec(v.worst!.rotationMs)} it took are not counted.`;
  return null;
}

export function paceText(before: PaceState, now: PaceState): string {
  if (now.pace > before.pace) return `Two in a row. The beat goes up to ${now.pace}.`;
  if (now.pace < before.pace) return `The beat goes down to ${now.pace}.`;
  if (now.streak > 0) return `Once more and the beat goes up.`;
  return "";
}

/** The try as a line: pairs solid, what was waited empty. The worst stop carries its length and its pair. */
export function lineParts(v: Verdict, shades: readonly [string, string]): SolveLinePart[] {
  const waits = [...v.gaps.filter((g) => g.stop).map((g) => ({ ...g, label: v.why === "stop" && g === v.worst ? `${s1(g.waitMs)} before the ${pairName(g.pair)}` : undefined })), ...v.inside.map((g) => ({ ...g, label: undefined }))].sort((a, b) => a.fromMs - b.fromMs);
  const out: SolveLinePart[] = [];
  v.pairs.forEach((p, k) => {
    // each pair begins where the one before ended, so that only a stop is empty
    let at = k === 0 ? 0 : v.pairs[k - 1].toMs;
    const colour = shades[k % 2];
    for (const w of waits.filter((x) => x.fromMs >= at && x.fromMs < p.toMs)) {
      if (w.fromMs > at) out.push({ from: at, to: w.fromMs, colour });
      out.push({ from: w.fromMs, to: w.fromMs + w.waitMs, label: w.label });
      at = w.fromMs + w.waitMs;
    }
    out.push({ from: at, to: p.toMs, colour });
  });
  return out;
}
