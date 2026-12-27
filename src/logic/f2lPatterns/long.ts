/**
 * Which algorithms of a case are too long to be learnt: the app's F2L sets
 * hold about ten for every case and slot, some of them three times as long as
 * need be. Turns alone say little, so the measure is the one that decides
 * about the solver's own way (good.ts `clearlyBetter`): another algorithm of
 * the same case saves SAVES turns AND is easier to turn by EASIER, by the
 * general finger model and not by how fast this solver turns. As it is
 * written: a slice or a wide turn is one turn.
 *
 * Where the top has to be turned before it depends on how the case comes, so
 * it has to hold from all four sides, and that turn is counted for neither.
 *
 * Pure.
 */

import { type State, applyMoves, solvedState } from "@wodzik/cubecore/core";
import type { AlgorithmCase, AlgorithmVariant } from "../../types/algorithm";
import { algEffort } from "../crossCoach/algEffort";
import { pairText } from "../insights/f2lAlgs";
import type { PairSlot } from "../lookahead/turns";
import { getDefaultVariant } from "../algGroupConfig";
import { SLOT_SUBGROUP } from "../solveCases";
import { SAVES, clearlyBetter, goodSolution, positionOf, solves, withAuf, writtenTurns } from "./good";
import { turnsOfAlg } from "./reading";

export interface Long {
  /** Turns it has, and those that are enough. */
  turns: number;
  enough: number;
  /** The algorithm of the case with so many: the chosen one where it is as short, else the one the app recommends. */
  instead: AlgorithmVariant;
}

const AUFS = ["", "U", "U2", "U'"];
/** The algorithm with the turn of the top it needs from here; null: it does not solve the case. */
function from(v: State, slot: PairSlot, alg: string): { written: string; tokens: string[] } | null {
  for (const auf of AUFS)
    try {
      const written = withAuf(auf, alg.replace(/[()]/g, " "));
      const tokens = turnsOfAlg(written);
      if (solves(v, slot, tokens)) return { written, tokens };
    } catch {
      return null;
    }
  return null;
}
/** Without the turn of the top before it. */
const bare = (written: string) => writtenTurns(written.replace(/^((?:y['2]?\s+)*)U['2]?\s+/, "$1"));

/** The too long ones of a case, by id. */
export function longOnes(kase: AlgorithmCase, slot: PairSlot): ReadonlyMap<string, Long> {
  const out = new Map<string, Long>();
  const position = positionOf(kase.name, slot, solvedState());
  if (!position) return out;
  const sides = AUFS.map((u) => (u ? applyMoves(position, u) : position));
  const goods = sides.map((v) => goodSolution(v, slot));
  if (goods.some((g) => !g?.caseId)) return out;
  const text = pairText(goods[0]!.tokens);
  const recommended = kase.algList.find((v) => {
    try {
      return pairText(turnsOfAlg(v.alg)) === text;
    } catch {
      return false;
    }
  });
  if (!recommended) return out;
  const enough = bare(goods[0]!.written);
  const chosen = getDefaultVariant(kase);
  const own = chosen && from(position, slot, chosen.alg);
  const instead = own && bare(own.written) <= enough ? chosen : recommended;
  for (const v of kase.algList) {
    if (v.id === instead.id || v.id === recommended.id) continue;
    const turned = sides.map((s) => from(s, slot, v.alg));
    const turns = turned[0] ? bare(turned[0].written) : 0;
    if (turns - enough < SAVES) continue;
    if (turned.every((t, i) => t && clearlyBetter(goods[i]!, t.tokens) && algEffort(t.written) > algEffort(goods[i]!.written))) out.set(v.id, { turns, enough, instead });
  }
  return out;
}

/** The same for a case as it lies in the algorithm sets; other sets have none. */
export function longIn(group: string, subgroup: string | undefined, kase: AlgorithmCase): ReadonlyMap<string, Long> {
  const slot = (Object.keys(SLOT_SUBGROUP) as PairSlot[]).find((s) => SLOT_SUBGROUP[s] === subgroup);
  return group === "f2l" && slot ? longOnes(kase, slot) : new Map();
}
/** Which algorithm of a case to practise: the chosen one, unless it is a too long one. */
export function toPractise(group: string, subgroup: string | undefined, kase: AlgorithmCase): AlgorithmVariant | undefined {
  const chosen = getDefaultVariant(kase);
  return (chosen && longIn(group, subgroup, kase).get(chosen.id)?.instead) ?? chosen;
}
/** The too long ones last, else as they were. */
export const longLast = <T,>(list: readonly T[], isLong: (x: T) => boolean): T[] => [...list.filter((x) => !isLong(x)), ...list.filter(isLong)];
export const longText = (l: Long): string => `${l.turns} turns, ${l.enough} are enough`;
