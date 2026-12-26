/**
 * How easy a KNOWN algorithm is to turn, as it is written: with rotations,
 * wide turns and slices. The finger model of effort.ts, with rules of thumb
 * for what a cross does not have:
 *
 * - No planning: it is known. Every turn still takes a little.
 * - A wide turn is the turn of its side with a bigger grip. f R f' is
 *   therefore far easier than the same turns of the cube as B U B'.
 * - M and S are slid with fingers of a hand that stays where it is.
 * - A rotation costs a new grip and the view of the pieces followed so far:
 *   about two turns. d and u with the rest going on from another side are the
 *   same, a little cheaper. A rotation that ends an algorithm is only how it
 *   is written: nobody turns it.
 *
 * PURE FUNCTIONS.
 */

import { effortOf, PLAN } from "./effort";
import { parseTokens } from "./crossModel";

const EACH = 0.3;
const WIDE = 0.25;
const ROTATION = 2;
/** d and u: a turn and a rotation in one. */
const TURN_AND_ROTATE = 2.2;
const SLICE: Record<string, number> = { M: 1.5, S: 1.7, E: 2.2 };

const ROTATIONS = /^[xyz]/;
/** The turns that are really made: without the rotations at the end. */
export function turnedTokens(alg: string): string[] {
  const tokens = alg.replace(/[()]/g, " ").split(/\s+/).filter(Boolean);
  while (tokens.length && ROTATIONS.test(tokens.at(-1)!)) tokens.pop();
  return tokens;
}

/** On the scale of effort.ts (one R is about 1). Letters with the cross down. */
export function algEffort(alg: string): number {
  let cost = 0;
  let run: string[] = [];
  const end = () => {
    if (run.length) cost += effortOf(parseTokens(run)).effort - PLAN * run.length;
    run = [];
  };
  for (const token of turnedTokens(alg)) {
    const letter = token[0];
    const rest = token.replace(/^.w?/, "").replace("2'", "2");
    if (ROTATIONS.test(letter)) {
      end();
      cost += ROTATION;
      continue;
    }
    cost += EACH;
    if (letter in SLICE) cost += SLICE[letter] * (rest === "2" ? 1.4 : 1);
    else if (letter === "d" || letter === "u") {
      end();
      cost += TURN_AND_ROTATE;
    } else {
      if (letter === letter.toLowerCase() || token[1] === "w") cost += WIDE;
      run.push(letter.toUpperCase() + rest);
    }
  }
  end();
  return Math.round(cost * 100) / 100;
}
