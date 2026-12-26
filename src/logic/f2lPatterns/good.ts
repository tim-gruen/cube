/**
 * A good solution of a pair, the way a person would do it: the case's
 * standard algorithm with the U turn before it, for that slot, counted in the
 * turns a cube reports. The fewest turns possible would be no fair measure:
 * nobody turns those.
 *
 * Six in ten pairs at the start of an F2L have a piece stuck in another slot
 * and are none of the 41 cases. Those are taken out first (a U turn, out, U,
 * back in: the everyday way), then solved as the case that makes, whichever
 * is shortest together. Slots already filled are never opened for it.
 *
 * Pure; states are seen with the cross on D (`view`).
 */

import { type Move, type State, applyMove, applyMoves, checks, formatAlg, simplify } from "@wodzik/cubecore/core";
import { type F2LSlot, recognizeF2L } from "@wodzik/cubecore/cfop";
import { slotContents } from "../insights/pairMistakes";
import { stdAlgTurns } from "../insights/pairEfficiency";
import { moveOf } from "../lookahead/turns";

export interface Good {
  /** "F2L 25"; null: a piece was stuck in another slot. */
  caseId: string | null;
  /** Letters with the cross down. */
  tokens: string[];
  turns: number;
}

const U = ["U", "U2", "U'"];
const AUFS = ["", ...U];
/** Out and in again with a turn of the top between: both sides a slot can be opened to. */
const OUT: Record<F2LSlot, readonly (readonly [string, string])[]> = {
  FR: [["R", "R'"], ["F'", "F"]],
  FL: [["L'", "L"], ["F", "F'"]],
  BR: [["R'", "R"], ["B", "B'"]],
  BL: [["L", "L'"], ["B'", "B"]],
};

const stdCache = new Map<string, Move[]>();
function std(preAuf: string, alg: string): Move[] {
  const pre = preAuf && preAuf !== "-" ? preAuf.trim() : "";
  const key = `${pre}|${alg}`;
  let m = stdCache.get(key);
  if (!m) stdCache.set(key, (m = stdAlgTurns(pre, alg)));
  return m;
}

/** The slots other than its own a piece of the pair is stuck in. */
function stuckIn(v: State, slot: F2LSlot): F2LSlot[] {
  const c = slotContents(v);
  return checks.SLOTS.filter((s) => s !== slot && (c[s].corner === slot || c[s].edge === slot));
}

function find(v: State, slot: F2LSlot, depth: number): { caseId: string | null; moves: Move[] } | null {
  const m = recognizeF2L(v, slot);
  if (m === "solved") return { caseId: null, moves: [] };
  if (m) return { caseId: m.id, moves: std(m.preAuf, m.alg) };
  if (depth === 0) return null;
  const solved = checks.solvedPairs(v);
  let best: Move[] | null = null;
  for (const from of stuckIn(v, slot)) {
    // stuck in a finished slot cannot be: its own pieces are there
    for (const pre of AUFS) {
      const a = pre ? applyMove(v, moveOf(pre)) : v;
      for (const [out, back] of OUT[from])
        for (const u of U) {
          const s = applyMove(applyMove(applyMove(a, moveOf(out)), moveOf(u)), moveOf(back));
          if (!solved.every((p) => checks.pairSolved(s, p))) continue;
          const rest = find(s, slot, depth - 1);
          if (!rest) continue;
          const moves = simplify([...(pre ? [moveOf(pre)] : []), moveOf(out), moveOf(u), moveOf(back), ...rest.moves]);
          if (!best || moves.length < best.length) best = moves;
        }
    }
  }
  return best && { caseId: null, moves: best };
}

/** Null: not a position with the cross done, or the pair is in. */
export function goodSolution(v: State, slot: F2LSlot): Good | null {
  if (!checks.crossSolved(v) || checks.pairSolved(v, slot)) return null;
  try {
    const f = find(v, slot, 1) ?? find(v, slot, 2);
    return f && { caseId: f.caseId, tokens: formatAlg(f.moves).split(" ").filter(Boolean), turns: f.moves.length };
  } catch {
    return null;
  }
}

/** Whether these turns solve the pair and leave the cross and the other pairs as they were. */
export function solves(v: State, slot: F2LSlot, tokens: readonly string[]): boolean {
  const s = applyMoves(v, tokens.join(" "));
  return checks.crossSolved(s) && checks.pairSolved(s, slot) && checks.solvedPairs(v).every((p) => checks.pairSolved(s, p));
}
