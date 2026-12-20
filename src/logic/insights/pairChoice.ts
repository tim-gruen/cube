/**
 * F2L pair choice (lookahead): at the start of each pair, what every pair
 * still open would have cost next — from the solver's pair efficiency
 * (pairEfficiency.ts, `PairEfficiency.others`) — against the pair the user
 * chose.
 *
 * A pair's cost is its case's standard algorithm (+1 for its pre-AUF), or
 * the optimal when there is no case (a piece stuck in another slot); the
 * chosen pair's is never more than the moves the user actually turned (a
 * 12-move case done in 7 was no costly pick).
 *
 * "Easier pair" (the scorecard's marker): an open pair with a recognised
 * case (not stuck) of at most PAIR_EASY_MOVES, PAIR_CHOICE_GAP or more under
 * the chosen one. It is only a ✗ (`flag`) when leaving it cost moves: the
 * next time that slot was solved, its case had become PAIR_CHOICE_LOST or
 * more moves dearer. An easy pair that stayed easy cost nothing — no ✗
 * (anti-nag: order alone is no mistake). At most one ✗ per solve.
 *
 * Measured on 147 real solves (584 pairs; a ~14 s solver): the marker shows
 * on 14 pairs, the ✗ on 11 pairs in 10 solves (one ✗ each) — the pair move
 * items (pairMovesItems.ts) on 51.
 *
 * Pure.
 */

import type { SolveRecord } from "../../types/solve";
import type { SolveFacts, Slot, VerdictItem } from "./types";
import type { PairEfficiency, PairOption } from "./pairEfficiency";
import { sec } from "./verdict";

/** An open pair this cheap or cheaper (standard algorithm with its pre-AUF) is an easy one: free pairs, a quick connected one. */
export const PAIR_EASY_MOVES = 5;
/** The chosen pair cost at least this much more than the easy one. */
export const PAIR_CHOICE_GAP = 3;
/** ✗: the easy pair, when its slot came, cost at least this many moves more. */
export const PAIR_CHOICE_LOST = 3;

export interface PairChoice {
  unit: PairEfficiency["unit"];
  /** The pair solved. */
  slot: string;
  /** Its cost: the standard algorithm (else the optimal), at most the moves turned. */
  chosenCost: number;
  /** The cheapest easy pair open at the start; null if none. */
  easier: PairOption | null;
  easierCost: number | null;
  /** When the easier pair's slot was solved later: that pair, its cost then and the moves turned. */
  later: { unit: PairEfficiency["unit"]; caseId: string | null; cost: number; movesUsed: number } | null;
  /** Moves the easy pair got dearer by (later cost − easierCost); null without a later pair. */
  lost: number | null;
  /** A ✗: the easy pair was there and got dearer. */
  flag: boolean;
}

/** What solving a pair next costs: its standard algorithm, else the optimal; null if neither. */
export function optionCost(o: Pick<PairOption, "stdAlgMoves" | "optimal">): number | null {
  return o.stdAlgMoves ?? o.optimal;
}

/** Per pair, in the list's order: the choice at its start (null without other open pairs / results stored before PAIRS_VERSION 2). */
export function pairChoices(eff: readonly PairEfficiency[]): (PairChoice | null)[] {
  return eff.map((e, i) => {
    if (!e.others?.length) return null;
    const own = optionCost(e);
    if (own === null) return null;
    const chosenCost = Math.min(own, e.movesUsed);
    let easier: PairOption | null = null;
    for (const o of e.others) {
      const c = optionCost(o);
      if (o.caseId === null || o.trapped || c === null || c > PAIR_EASY_MOVES) continue;
      if (!easier || c < optionCost(easier)!) easier = o;
    }
    const easierCost = easier ? optionCost(easier)! : null;
    if (!easier || easierCost === null || chosenCost - easierCost < PAIR_CHOICE_GAP) return { unit: e.unit, slot: e.slot, chosenCost, easier: null, easierCost: null, later: null, lost: null, flag: false };
    const next = eff.slice(i + 1).find((x) => x.slot === easier.slot);
    const nextCost = next ? optionCost(next) : null;
    // its case then, at most what was turned (the case may have got easier again by the user's own moves)
    const later = next && nextCost !== null ? { unit: next.unit, caseId: next.caseId, cost: Math.min(nextCost, next.movesUsed), movesUsed: next.movesUsed } : null;
    const lost = later ? later.cost - easierCost : null;
    return { unit: e.unit, slot: e.slot, chosenCost, easier, easierCost, later, lost, flag: lost !== null && lost >= PAIR_CHOICE_LOST };
  });
}

const pairNo = (unit: string) => unit.slice(4);

/** Case groups (speedcubedb's) in a few words: "a free pair". */
const GROUP_WORDS: Record<string, string> = {
  "Free Pairs": "a free pair",
  "Connected Pairs": "a connected pair",
  "Disconnected Pairs": "a split pair",
  "Corner In Slot": "corner in its slot",
  "Edge In Slot": "edge in its slot",
  "Pieces In Slot": "both pieces in the slot",
};

/** "F2L 3, a free pair" / "a piece stuck in another slot". */
export function caseWords(o: { caseId: string | null; group?: string | null; trapped?: boolean }): string {
  if (!o.caseId) return o.trapped ? "a piece stuck in another slot" : "no standard case";
  const g = o.group ? GROUP_WORDS[o.group] : undefined;
  return g ? `${o.caseId}, ${g}` : o.caseId;
}


/**
 * The ✗ for the costliest flagged choice of the solve (at most one): the
 * easy pair left, what it became. Appended after the verdict like the pair
 * move items, never ranked into it.
 */
export function pairChoiceItems(rec: SolveRecord | null, facts: SolveFacts, eff: readonly PairEfficiency[] | null): VerdictItem[] {
  if (!eff) return [];
  const flagged = pairChoices(eff).filter((c): c is PairChoice => !!c?.flag && !!c.easier && !!c.later);
  if (!flagged.length) return [];
  const c = [...flagged].sort((a, b) => b.lost! - a.lost!)[0];
  const e = eff.find((x) => x.unit === c.unit)!;
  const easy = c.easier!;
  const later = c.later!;
  const lu = facts.units.find((x) => x.id === later.unit);
  const perMove = lu && lu.moves > 0 ? lu.turnMs / lu.moves : 150;
  const ms = Math.max(1, Math.round(c.lost! * perMove));
  const u = facts.units.find((x) => x.id === c.unit);
  const t = rec ? rec.moves.map((m) => m.relativeMs) : [];
  const first = u?.startMove ?? null;
  const last = u?.endMove ?? null;
  const laterTrapped = !!eff.find((x) => x.unit === later.unit)?.trapped;
  const laterCase = later.caseId ? `had become ${later.caseId}` : laterTrapped ? "had a piece stuck in another slot" : "was no standard case";
  const chosenCase = e.caseId ? `: ${caseWords(e)},` : e.trapped ? ", with a piece stuck in another slot," : ",";
  const tookMore = later.movesUsed > later.cost ? ` (you took ${later.movesUsed})` : "";
  return [
    {
      id: `pair:choice:${c.unit}`,
      kind: "bad",
      ms,
      confidence: "medium",
      unit: c.unit,
      title: `Pair ${pairNo(c.unit)}: ${e.slot} first — ${easy.slot} was a ${c.easierCost}-move pair`,
      evidence:
        `At the start of pair ${pairNo(c.unit)}, ${easy.slot} was ${caseWords(easy)} — ${c.easierCost} moves${easy.stdAlg ? ` (${easy.stdAlg})` : ""}. ` +
        `You solved ${e.slot} first${chosenCase} in ${e.movesUsed} moves. ` +
        `By pair ${pairNo(later.unit)}, ${easy.slot} ${laterCase} — ${later.cost} moves${tookMore}. ` +
        `Look for an easy pair before starting a harder one.`,
      phrase: `an easy ${easy.slot} pair left in pair ${pairNo(c.unit)}`,
      replay: rec && first !== null && last !== null ? { fromMs: first > 0 ? (t[first - 1] ?? 0) : 0, toMs: t[last] ?? 0, fromMove: first, toMove: last } : undefined,
      // F2L from this position: every pair still open, to practise the choice
      drill: { type: "trainer", trainer: "f2l", stage: c.unit, slots: [e.slot, ...(e.others ?? []).map((o) => o.slot)] as Slot[] },
      streak: 1,
      show: "row",
    },
  ];
}
