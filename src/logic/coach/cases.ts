/**
 * What is known about a last-layer or F2L case without looking at the
 * solver: how often it really comes up (from the orbit of the case under
 * U turns, not from how often it happened to be seen), and how long its
 * standard algorithm is (a 14-move case takes longer than a 7-move one; that
 * alone is no weakness).
 *
 * Pure; worked out once.
 */

import { applyMoves, invert, parseAlg, solvedState, toFaceTurns, toFaceletString } from "@wodzik/cubecore/core";
import { F2L_CASES, OLL_CASES, PLL_CASES } from "@wodzik/cubecore/cfop";

export type DrillKind = "oll" | "pll" | "f2l";
const AUFS = ["", "U", "U2", "U'"];

const lengthOf = (alg: string) => {
  try {
    return parseAlg(alg.replace(/[()]/g, " ")).filter((m) => !"xyz".includes(String(m.family))).length;
  } catch {
    return 0;
  }
};

interface Info {
  /** 0 … 1 a solve; null: not a matter of chance (F2L). */
  chance: number | null;
  /** Moves of the standard algorithm. */
  length: number;
}
let table: Map<string, Info> | null = null;

function build(): Map<string, Info> {
  const out = new Map<string, Info>();
  const base = (alg: string) => applyMoves(solvedState(), invert(toFaceTurns(alg).moves));
  /** The top's yellow stickers: what an OLL case is. */
  const orientation = (s: ReturnType<typeof solvedState>) => toFaceletString(s).replace(/[^U]/g, ".");
  for (const c of OLL_CASES) {
    const seen = new Set(AUFS.map((a) => orientation(a ? applyMoves(base(c.alg), a) : base(c.alg))));
    out.set(`oll:${c.id}`, { chance: seen.size / 216, length: lengthOf(c.alg) });
  }
  for (const c of PLL_CASES) {
    const seen = new Set<string>();
    // turned as a whole before (where the case is) and after (which way the top is off)
    for (const pre of AUFS)
      for (const post of AUFS) {
        const alg = `${pre} ${c.alg} ${post}`.trim();
        seen.add(toFaceletString(base(alg)));
      }
    out.set(`pll:${c.id}`, { chance: seen.size / 288, length: lengthOf(c.alg) });
  }
  for (const c of F2L_CASES) out.set(`f2l:${c.id}`, { chance: null, length: Math.max(...Object.values(c.algs).map((a) => lengthOf(String(a)))) });
  return out;
}

/** `name`: as solveCases names it ("OLL 27", "T", "F2L 5"). */
export const caseInfo = (kind: DrillKind, name: string): Info | null => (table ??= build()).get(`${kind}:${name}`) ?? null;
/** Every case of a set with its chance. */
export const casesOf = (kind: DrillKind) => [...(table ??= build())].filter(([k]) => k.startsWith(`${kind}:`)).map(([k, v]) => ({ name: k.slice(kind.length + 1), ...v }));
/** The mean algorithm length, each case weighted by its chance. */
export function meanLength(kind: "oll" | "pll"): number {
  const cs = casesOf(kind);
  return cs.reduce((a, c) => a + c.chance! * c.length, 0) / cs.reduce((a, c) => a + c.chance!, 0);
}
