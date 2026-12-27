/**
 * The one sentence of the Coach page: what the user does, what it is at the
 * goal, and what to do about it today. "You wait 2.6 s before your pairs. At
 * 12 s it is about 1.1 s. Today: find the next pair before you turn."
 *
 * The figure at the goal is LEVEL_PARTS and GAP_TARGETS: the stages are
 * Zemdegs' estimates, the parts inside them a rule of thumb, so "about"
 * (docs/coach/13-session.md has them all). Where the app has no such figure,
 * or the user is there already, the reason of the plan stands instead.
 *
 * Pure.
 */

import { GAP_TARGETS } from "../insights/gapTargets";
import { LEVEL_MOVES, LEVEL_PARTS, type Level } from "../insights/levels";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import { cueFor, howOf } from "../practice/howTo";
import { currentRows } from "./goal";
import { mean } from "./stats";
import type { CoachRow, StoredBlock } from "./types";

/** The unit never stands alone on the next line. */
const s1 = (ms: number) => `${(Math.round(ms / 100) / 10).toFixed(1)}\u00a0s`;
/** So much over it is worth comparing; closer, both numbers would look the same. */
const CLOSE = 1.15;

/** What the subject is measured by: the user's average, the goal's, and the sentence. */
function measured(b: StoredBlock, rows: readonly CoachRow[], level: Level): { now: number; goal: number; say: (x: string) => string; unit?: (x: number) => string } | null {
  const L = LEVEL_PARTS[level];
  const G = GAP_TARGETS[level];
  const avg = (of: (r: CoachRow) => number | null) => mean(rows.flatMap((r) => of(r) ?? []));
  const pairs = (k: "look" | "pause") => avg((r) => r.pairs.reduce((a, p) => a + p[k], 0));
  // one wait: the whole gap between two turns, as everywhere
  const gap = (of: (r: CoachRow) => number | null) => avg(of) + TURN_ALLOWANCE_MS;
  switch (b.skill) {
    case "cross":
      // which crosses cost the time says more than all of them together
      if (b.how?.id === "cross-along" || b.how?.id === "cross-bottom-turn") return null;
      return { now: avg((r) => r.parts.cross), goal: L.cross, say: (x) => `Your cross takes ${x}.` };
    case "first-pair":
    case "first-corner":
    case "first-edge":
      return { now: gap((r) => (r.pairs[0]?.ok ? r.pairs[0].look : null)), goal: G.first, say: (x) => `You wait ${x} before your first pair.` };
    case "two-pairs":
      return { now: gap((r) => (r.pairs[1]?.ok ? r.pairs[1].look : null)), goal: G.pair, say: (x) => `You wait ${x} before your second pair.` };
    case "lookahead":
      return { now: pairs("look"), goal: L.f2lBetween, say: (x) => `You wait ${x} before your pairs.` };
    case "slots:moves":
      if (b.part === "f2l_wait") return { now: pairs("pause"), goal: L.f2lInside, say: (x) => `You stop for ${x} inside your pairs.` };
      return { now: avg((r) => r.pairs.reduce((a, p) => a + p.moves, 0)), goal: LEVEL_MOVES[level].f2l, say: (x) => `Your F2L takes ${x}.`, unit: (x) => `${Math.round(x)} turns` };
    case "slots:all":
      return { now: avg((r) => r.parts.f2l_turn), goal: L.f2lTurn, say: (x) => `Turning your pairs takes ${x}.` };
    case "recog:oll":
    case "ll-flow":
      return { now: gap((r) => (r.oll.ok ? r.oll.look : null)), goal: G.oll, say: (x) => `You take ${x} to see the OLL.` };
    case "recog:pll":
    case "ll-flow:pll":
      return { now: gap((r) => (r.pll.ok ? r.pll.look : null)), goal: G.pll, say: (x) => `You take ${x} to see the PLL.` };
    case "clean":
      return { now: avg((r) => r.parts.mistakes), goal: L.mistakes, say: (x) => `Mistakes cost you ${x} a solve.` };
    default:
      return null;
  }
}

/** `why`: the plan's reason with today's numbers. `rows`: newest first. */
export function todayText(b: StoredBlock, why: string, rows: readonly CoachRow[], level: Level): string {
  const m = measured(b, currentRows(rows), level);
  const unit = m?.unit ?? s1;
  const facts = m && m.now > m.goal * CLOSE ? `${m.say(unit(m.now))} At ${level}\u00a0s it is about ${unit(m.goal)}.` : why;
  // why this one today says what is done as well
  if (b.intro) return `${b.intro} ${facts}`;
  const how = howOf(b);
  const cue = !how ? "" : how.id === "find-first" ? "find the next pair before you turn." : cueFor(how);
  return cue ? `${facts} Today: ${cue[0].toLowerCase()}${cue.slice(1)}` : facts;
}
