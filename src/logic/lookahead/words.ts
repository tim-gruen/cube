/**
 * What the drill says after a try: passed or not, and one fact. "You stopped"
 * and "you turned the top back and forth", never "you did not look ahead" or
 * "you guessed": turns and gaps are all the cube can see. What it means is
 * for many tries to show (logic/f2lPatterns).
 *
 * Pure.
 */

import type { SolveLinePart } from "../../components/SolveLine";
import { SLOT_WORDS } from "../f2lPatterns/held";
import type { LostMoment, Verdict } from "./judge";
import type { PairSlot } from "./turns";

const s1 = (ms: number) => (ms / 1000).toFixed(1);
/** With its unit, never on two lines. */
export const sec = (ms: number) => `${s1(ms)}\u00a0s`;
export const pairName = (pair: number) => ["first", "second", "third", "last"][pair - 1];

export const headline = (v: Verdict): string => (v.passed ? "Passed" : "Not passed");

const pairWords = (held: PairSlot | null, pair: number) => `the ${held ? SLOT_WORDS[held] : pairName(pair)} pair`;
export const worstLost = (v: Verdict): LostMoment | null => v.lost.reduce<LostMoment | null>((a, l) => (!a || l.turns > a.turns ? l : a), null);

export function lostText(l: LostMoment): string {
  const pair = pairWords(l.held, l.pair);
  switch (l.kind) {
    case "to-and-fro":
      return `You turned the top back and forth ${l.before ? "before" : "at"} ${pair}.`;
    case "undone":
      return `At ${pair} you turned ${l.turns > 2 ? "some moves" : "a move"} and took ${l.turns > 2 ? "them" : "it"} back.`;
    case "detour":
      return l.beganHeld && l.held ? `You got ${pairWords(l.beganHeld, l.pair)} ready, then put the ${SLOT_WORDS[l.held]} one in.` : `${l.turns} turns at ${pair} brought it no closer.`;
    case "wrong":
      // the pair it is about need not be the one that was being solved
      if (l.wrong === "broken") return l.held ? `You took ${pair} out again.` : `You took a finished pair out again, at the ${pairName(l.pair)} pair.`;
      return l.wrong === "slot" ? `${pair[0].toUpperCase()}${pair.slice(1)} went into the wrong slot first.` : `${pair[0].toUpperCase()}${pair.slice(1)} went in the wrong way round first.`;
  }
}

/** The one fact. */
export function fact(v: Verdict): string {
  if (v.why === "stop") return `You stopped ${sec(v.worst!.waitMs)} before the ${pairName(v.worst!.pair)} pair.`;
  if (v.why === "lost") return lostText(worstLost(v)!);
  if (v.why === "slow") return `${sec(v.timeMs - v.limitMs)} slower than the beat.`;
  return v.needed === null ? `${v.turns} turns.` : `${v.turns} turns, about ${v.needed} needed.`;
}

const LOST_COLOUR = "var(--color-gray-700)";
/** The try as a line: pairs solid, what was waited empty, turns that achieved nothing grey. What it failed on carries a label. */
export function lineParts(v: Verdict, shades: readonly [string, string]): SolveLinePart[] {
  const waits = [...v.gaps.filter((g) => g.stop).map((g) => ({ ...g, label: v.why === "stop" && g === v.worst ? `${s1(g.waitMs)} before the ${pairName(g.pair)}` : undefined })), ...v.inside.map((g) => ({ ...g, label: undefined }))].sort((a, b) => a.fromMs - b.fromMs);
  const worst = v.why === "lost" ? worstLost(v) : null;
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
  return v.lost.reduce((parts, l) => greyed(parts, l, l === worst ? `${l.turns} turns for nothing` : undefined), out);
}
/** The same line with the solid between two moments in grey. */
function greyed(parts: readonly SolveLinePart[], l: LostMoment, label?: string): SolveLinePart[] {
  let named = false;
  return parts.flatMap((p) => {
    const from = Math.max(p.from, l.fromMs);
    const to = Math.min(p.to, l.toMs);
    if (!p.colour || to <= from) return [p];
    const mine: SolveLinePart = { from, to, colour: LOST_COLOUR, label: named ? undefined : label };
    named = true;
    return [...(from > p.from ? [{ ...p, to: from }] : []), mine, ...(to < p.to ? [{ ...p, from: to, label: undefined }] : [])];
  });
}
