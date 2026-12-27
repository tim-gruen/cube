/**
 * The ways a good solver would think of for a pair: the recommended one, the
 * others listed for the case (f2lPatterns/cases), and one everyday trick with
 * a slot that is still free: open it, turn the top, close it, and the pair is
 * a plain insert. The trick only counts where a person sees it: it has to save
 * TRICK_SAVES turns, and end in one of the four three-turn inserts.
 *
 * Remembered by where the pieces are and which slots are filled: a way depends
 * on nothing else. Pure; states are seen with the cross on D (`view`).
 */

import { type State, applyMove, applyMoves, checks, formatAlg, simplify, toFaceTurns } from "@wodzik/cubecore/core";
import { algEffort } from "../crossCoach/algEffort";
import { F2L_WAYS } from "../f2lPatterns/cases";
import { goodSolution, solves, withAuf } from "../f2lPatterns/good";
import { type PairAt, pairAt } from "../f2lPatterns/where";
import { type PairSlot, moveOf } from "../lookahead/turns";
import { indexOf } from "./pieces";

export interface Way {
  /** Letters with the cross down, one a turn. */
  tokens: string[];
  /** … as crossModel numbers. */
  moves: number[];
  written: string;
  effort: number;
  /** "F2L 25"; null: a piece was stuck in another slot. */
  caseId: string | null;
  /** The free slot it uses. */
  through?: PairSlot;
}

export const TRICK_SAVES = 2;
const INSERTS = new Set(["F2L 1", "F2L 2", "F2L 3", "F2L 4"]);
const AUFS = ["", "U", "U2", "U'"];
const OPEN: Record<PairSlot, readonly (readonly [string, string])[]> = {
  FR: [["R", "R'"], ["F'", "F"]],
  FL: [["L'", "L"], ["F", "F'"]],
  BR: [["R'", "R"]],
  BL: [["L", "L'"]],
};

const way = (written: string, tokens: string[], caseId: string | null, through?: PairSlot): Way => ({ tokens, moves: tokens.map(indexOf), written, effort: algEffort(written), caseId, ...(through && { through }) });
export const faceTokens = (written: string): string[] => formatAlg(simplify(toFaceTurns(written).moves)).split(" ").filter(Boolean);

const cache = new Map<number, Way[]>();
export function waysFor(v: State, slot: PairSlot, at: PairAt | null = pairAt(v, slot)): Way[] {
  if (!at) return [];
  const filled = checks.SLOTS.reduce((a, s, i) => a | (checks.pairSolved(v, s) ? 1 << i : 0), 0);
  const key = ((checks.SLOTS.indexOf(slot) * 16 + filled) * 24 + at.corner) * 24 + at.edge;
  let found = cache.get(key);
  if (!found) cache.set(key, (found = find(v, slot)));
  return found;
}

function find(v: State, slot: PairSlot): Way[] {
  const good = goodSolution(v, slot);
  if (!good) return [];
  const out = [way(good.written, good.tokens, good.caseId)];
  const add = (w: Way) => {
    if (!out.some((o) => o.tokens.join() === w.tokens.join())) out.push(w);
  };
  if (good.caseId)
    for (const alg of F2L_WAYS[slot][good.caseId].slice(1))
      for (const auf of AUFS) {
        const written = withAuf(auf, alg);
        const tokens = faceTokens(written);
        if (!solves(v, slot, tokens)) continue;
        add(way(written, tokens, good.caseId));
        break;
      }
  let trick: Way | null = null;
  for (const free of checks.SLOTS) {
    if (free === slot || checks.pairSolved(v, free)) continue;
    for (const pre of AUFS) {
      const a = pre ? applyMove(v, moveOf(pre)) : v;
      for (const [open, close] of OPEN[free])
        for (const u of AUFS.slice(1)) {
          const s = applyMoves(a, `${open} ${u} ${close}`);
          const rest = goodSolution(s, slot);
          if (!rest?.caseId || !INSERTS.has(rest.caseId)) continue;
          const written = [pre, open, u, close, rest.written].filter(Boolean).join(" ");
          const tokens = faceTokens(written);
          if (tokens.length > good.turns - TRICK_SAVES || !solves(v, slot, tokens)) continue;
          const w = way(written, tokens, good.caseId, free);
          if (!trick || w.effort < trick.effort) trick = w;
        }
    }
  }
  if (trick) add(trick);
  return out;
}
