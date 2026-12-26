/**
 * Known F2L algorithms in a stretch of turns: every standard algorithm, for
 * every slot and however the cube is turned around its up axis. Many of them
 * take a finished pair out for a few turns or park a piece in another slot,
 * which looks exactly like a mistake turn by turn (pairMistakes.ts), so a
 * stretch that is one of them, and does win a pair, is told apart here.
 *
 * Compared as merged face turns (R R = R2) without the top-layer turns at
 * either end; two turns of opposite faces count in either order.
 *
 * Pure.
 */

import { F2L_CASES } from "@wodzik/cubecore/cfop";
import { toFaceTurns, formatAlg } from "@wodzik/cubecore/core";

interface Turn {
  face: string;
  /** 1 … 3 quarter turns. */
  q: number;
}

const quarter = (m: string) => (m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1);
const AXIS: Record<string, string> = { U: "y", D: "y", R: "x", L: "x", F: "z", B: "z" };
/** Letters after the cube is turned by y. */
const Y: Record<string, string> = { F: "R", R: "B", B: "L", L: "F" };

/** Adds a move to merged turns (R after R L is R2 L). */
function add(out: Turn[], move: string): void {
  const face = move[0];
  const last = out.at(-1);
  const prev = out.at(-2);
  const same = last?.face === face ? last : last && prev && AXIS[last.face] === AXIS[face] && prev.face === face ? prev : null;
  if (!same) out.push({ face, q: quarter(move) });
  else {
    same.q = (same.q + quarter(move)) % 4;
    if (same.q === 0) out.splice(out.indexOf(same), 1);
  }
}
function merged(moves: readonly string[]): Turn[] {
  const out: Turn[] = [];
  for (const m of moves) add(out, m);
  return out;
}
/** As text, two neighbouring turns of opposite faces in alphabetical order (done on the stretch, not on the solve: its first turn may be opposite to the last of the pair before). */
function text(ts: readonly Turn[]): string {
  const xs = [...ts];
  for (let i = 1; i < xs.length; i++) if (AXIS[xs[i - 1].face] === AXIS[xs[i].face] && xs[i - 1].face > xs[i].face) [xs[i - 1], xs[i]] = [xs[i], xs[i - 1]];
  return xs.map((t) => t.face + t.q).join(" ");
}
function trimmed(ts: Turn[]): Turn[] {
  let a = 0;
  let b = ts.length;
  while (a < b && ts[a].face === "U") a++;
  while (b > a && ts[b - 1].face === "U") b--;
  return ts.slice(a, b);
}

/** A pair's turns (letters with the cross down) as one text: merged, without the top-layer turns at either end. */
export const pairText = (tokens: readonly string[]): string => text(trimmed(merged(tokens)));

let known: { texts: Set<string>; longest: number } | null = null;
function algs() {
  if (known) return known;
  const texts = new Set<string>();
  let longest = 0;
  for (const c of F2L_CASES)
    for (const alg of Object.values(c.algs)) {
      let moves = formatAlg(toFaceTurns(alg.replace(/[()]/g, " ")).moves).split(" ");
      for (let k = 0; k < 4; k++) {
        const ts = trimmed(merged(moves));
        texts.add(text(ts));
        longest = Math.max(longest, ts.length);
        moves = moves.map((m) => (Y[m[0]] ?? m[0]) + m.slice(1));
      }
    }
  return (known = { texts, longest });
}

/**
 * The stretches (raw indices, inclusive) of moves `from … to` that are a
 * known algorithm. `held(i)`: raw move i, lettered with the cross on the
 * bottom. Whether one did win a pair is the caller's to check.
 */
export function knownAlgSpans(held: (i: number) => string, from: number, to: number): { from: number; to: number }[] {
  const { texts, longest } = algs();
  const out: { from: number; to: number }[] = [];
  // from every move anew: what was turned before must not merge into the stretch
  for (let i = from; i <= to; i++) {
    if (held(i)[0] === "U") continue;
    const ts: Turn[] = [];
    for (let j = i; j <= to; j++) {
      add(ts, held(j));
      if (ts.length > longest + 1) break;
      if (texts.has(text(ts))) out.push({ from: i, to: j });
    }
  }
  return out;
}
