/**
 * The U turn after a PLL: did it follow without a stop, and the right way?
 *
 * Whoever knows the last turn before the algorithm ends does it as the
 * algorithm's own next turn. Whoever has to look first stops for some tenths of
 * a second, or turns, looks and turns back. Both can be seen in the turns: the
 * moment from which only the top layer is off, and what came after.
 *
 * Pure.
 */

import { type Frame, type State, applyMove, applyMoves, isSolved, parseAlg, solvedState, toFaceTurns, invert, unreframe } from "@wodzik/cubecore/core";
import { PLL_CASES } from "@wodzik/cubecore/cfop";
import type { TimedMove } from "./turns";

/** A wait up to this long is still one flow: a turn takes about a quarter of a second at 15 s. A rule of thumb. */
export const FLOW_MS = 400;

export interface LastTurn {
  /** Which it was, as held ("" when the PLL ended solved). */
  turn: "" | "U" | "U2" | "U'";
  /** From the PLL's last turn to it. Null: there was none to do. */
  waitMs: number | null;
  /** Turned another way first, or too far. */
  corrected: boolean;
}

export const inOneGo = (t: LastTurn): boolean => !t.corrected && (t.waitMs ?? 0) <= FLOW_MS;

const TURNS = ["", "U", "U2", "U'"] as const;

/** `moves` as the cube reports them, from `start` to solved; `frame`: how it is held. Null: it does not end solved. */
export function lastTurnOf(start: State, moves: readonly TimedMove[], frame: Frame): LastTurn | null {
  const top = frame.face.U;
  /** Quarters the top is off, clockwise turns still to do; null: more than the top is off. */
  const off = (s: State): number | null => {
    for (let q = 0; q < 4; q++) if (isSolved(q ? applyMoves(s, parseAlg(top + ["", "", "2", "'"][q])) : s)) return q;
    return null;
  };
  let s = start;
  const after: (number | null)[] = [];
  for (const m of moves) {
    for (const t of parseAlg(m.move)) s = applyMove(s, t);
    after.push(off(s));
  }
  if (after.at(-1) !== 0) return null;
  // the first moment from which it was only the top
  let i = after.length - 1;
  while (i > 0 && after[i - 1] !== null) i--;
  const need = after[i]!;
  if (need === 0 && i === moves.length - 1) return { turn: "", waitMs: null, corrected: false };
  const rest = moves.slice(i + 1).filter((m) => m.move[0] === top);
  const quarters = rest.reduce((n, m) => n + (m.move.includes("2") ? 2 : 1), 0);
  return { turn: TURNS[need], waitMs: rest.length ? rest[0].at - moves[i].at : null, corrected: quarters > (need === 2 ? 2 : need === 0 ? 0 : 1) };
}

export interface LastLayerCase {
  /** The cube, as it is (not as held). */
  state: State;
  name: string;
}

/** A PLL of `names` (all without), from a random side, with a last U turn to do however the case's own algorithm ends. */
export function pllWithLastTurn(frame: Frame, names?: readonly string[], random: () => number = Math.random): LastLayerCase {
  const pick = <X>(xs: readonly X[]) => xs[Math.floor(random() * xs.length)];
  const pool = PLL_CASES.filter((c) => !names?.length || names.includes(c.id));
  const kase = pick(pool.length ? pool : PLL_CASES);
  const way = `${pick(TURNS)} ${kase.alg} ${pick(TURNS.slice(1))}`;
  return { name: kase.id, state: unreframe(applyMoves(solvedState(), invert(toFaceTurns(way).moves)), frame) };
}
