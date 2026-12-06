/**
 * ✗ items for F2L pairs that took more moves than needed (user feedback 5),
 * from the solver's pair efficiency (pairEfficiency.ts, computed lazily
 * through useSolverFacts). They arrive after the verdict, so they are
 * appended to it, never ranked into it: the existing items keep their order
 * and numbers.
 *
 * Pure.
 */

import type { SolveRecord } from "../../types/solve";
import type { SolveFacts, VerdictItem } from "./types";
import type { PairEfficiency } from "./pairEfficiency";
import { SLOT_SUBGROUP } from "../solveCases";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { sec } from "./verdict";

/** One item per flagged pair, the most excess first. */
export function pairMovesItems(rec: SolveRecord | null, facts: SolveFacts, eff: readonly PairEfficiency[] | null): VerdictItem[] {
  if (!eff) return [];
  const t = rec ? rec.moves.map((m) => m.relativeMs) : [];
  return eff
    .filter((e) => e.flag)
    .sort((a, b) => b.excess - a.excess)
    .map((e): VerdictItem => {
      const u = facts.units.find((x) => x.id === e.unit);
      const perMove = u && u.moves > 0 ? u.turnMs / u.moves : 150;
      const ms = Math.max(1, Math.round(e.excess * perMove));
      const ref = e.stdAlgMoves !== null && e.stdAlg ? `the standard algorithm is ${e.stdAlgMoves} (${e.stdAlg})` : null;
      const opt = `the shortest is ${e.optimal} (${e.optimalAlg})`;
      const pair = `Pair ${e.unit.slice(4)} (${e.slot})`;
      const what = e.caseId ? `${e.caseId}` : "the pair";
      const first = u?.startMove ?? null;
      const last = u?.endMove ?? null;
      return {
        id: `pair:moves:${e.unit}`,
        kind: "bad",
        ms,
        confidence: "medium",
        unit: e.unit,
        title: `${pair}: ${e.movesUsed} moves for ${what}`,
        evidence: `${e.movesUsed} moves; ${ref ? `${ref}, ${opt}` : opt}. About ${sec(ms)} s of turning more than needed.`,
        phrase: `${e.excess} extra moves in pair ${e.unit.slice(4)}`,
        replay:
          rec && first !== null && last !== null
            ? { fromMs: first > 0 ? (t[first - 1] ?? 0) : 0, toMs: t[last] ?? 0, fromMove: first, toMove: last }
            : undefined,
        drill: e.caseId ? { type: "drill", kind: "f2l", name: e.caseId, subgroup: SLOT_SUBGROUP[e.slot as F2LSlot] ?? "front-right" } : undefined,
        streak: 1,
        show: "row",
      };
    });
}
