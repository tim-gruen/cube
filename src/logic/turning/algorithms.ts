/**
 * Two questions about the user's algorithms: which of them has these turns in
 * it (the last part of the drill), and how a last layer was held, told by the
 * algorithm it was done with (for turnSpeed, where no rotations were recorded).
 * Only algorithms written with turns of the six sides: nothing else has one
 * reading as single turns.
 *
 * Pure.
 */

import { type Face, FRAMES } from "@wodzik/cubecore/core";
import { heldMove } from "../algDrill/hold";
import { tokensOf } from "../algDrill/turns";

const FACE_TURN = /^[URFDLB](2'?|')?$/;
/** "U2'" is "U2": the cube reports neither. */
const plain = (t: string) => (t.includes("2") ? `${t[0]}2` : t);

/** Its turns; null: written with slices, wide turns or rotations. */
export function faceTurns(alg: string): string[] | null {
  const tokens = tokensOf(alg);
  return tokens.length && tokens.every((t) => FACE_TURN.test(t)) ? tokens.map(plain) : null;
}

/** Longer ones are more to remember than to turn. */
const LONGEST = 16;

export interface Around {
  kind: "oll" | "pll";
  name: string;
  tokens: string[];
  /** Where the sequence begins in it. */
  at: number;
}
export interface OwnAlgorithm {
  kind: "oll" | "pll";
  name: string;
  alg: string;
  /** It has been turned here: known. */
  known: boolean;
  /** How often the case comes up. */
  chance: number;
}
/** The algorithm to practise the sequence in: known ones first, then what comes up most. */
export function algorithmWith(sequence: readonly string[], own: readonly OwnAlgorithm[]): Around | null {
  const want = sequence.map(plain).join(" ");
  const found = own
    .flatMap((a) => {
      const tokens = faceTurns(a.alg);
      if (!tokens || tokens.length > LONGEST || tokens.length <= sequence.length) return [];
      const at = tokens.findIndex((_, i) => tokens.slice(i, i + sequence.length).join(" ") === want);
      return at < 0 ? [] : [{ a, tokens, at }];
    })
    .sort((x, y) => Number(y.a.known) - Number(x.a.known) || y.a.chance - x.a.chance)[0];
  return found ? { kind: found.a.kind, name: found.a.name, tokens: found.tokens, at: found.at } : null;
}

/** Where in these turns of the cube the algorithm begins (the top may be turned first), and the frame it was held in, with that side down; null: they are not this algorithm. */
export function heldAs(alg: string, moves: readonly string[], down: Face): { frame: number; at: number } | null {
  const tokens = faceTurns(alg);
  if (!tokens) return null;
  const quarters = tokens.flatMap((t) => (t.includes("2") ? [t, t] : [t]));
  for (const f of FRAMES) {
    if (f.face.D !== down) continue;
    for (let at = 0; at + quarters.length <= moves.length; at++) {
      const held = moves.slice(at, at + quarters.length).map((m) => heldMove(m, f));
      // a half turn goes either way round
      if (quarters.every((q, i) => (q.includes("2") ? held[i][0] === q[0] : held[i] === q))) return { frame: f.id, at };
      if (moves[at][0] !== f.face.U) break;
    }
  }
  return null;
}
