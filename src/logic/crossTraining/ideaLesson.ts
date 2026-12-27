/**
 * How an idea is shown before it is practised: one example played on the cube
 * on the screen, only the edges it is about in colour, then a second one to
 * turn along with. Scrambles and ways from docs/coach/17-cross-theory.md; what
 * is said of each turn is read from the turn (ideaDrill turnText).
 *
 * Pure.
 */

import { type Frame, type State, applyMoves, reframe, solvedState, unreframe } from "@wodzik/cubecore/core";
import { CROSS_SIDES, type CrossState, EDGES, parseTokens, readCross, turn } from "../crossCoach/crossModel";
import { capital, edgeNames } from "../crossCoach/steps";
import { frameForBottom } from "../trainerCatalog";
import { rotatedFrame } from "../crossCoach/coach";
import { ideaTurns, sideTurns, turnText } from "./ideaDrill";
import type { DrillIdea } from "./ideaText";

interface Example {
  scramble: string;
  /** The front the way is written for, white down: green or orange. */
  front: "green" | "orange";
  way: string;
  /** The turns shown: from the one before which it starts, up to this one. */
  from: number;
  to: number;
}

export const EXAMPLES: Record<DrillIdea, { shown: Example; along: Example }> = {
  along: {
    shown: { scramble: "D F2 L F2 B U L D' R2 B' L2 U F2 L2 U B2 L2 U' L2 D2 R2", front: "orange", way: "F' U' D' R F R'", from: 4, to: 6 },
    along: { scramble: "L' U' R2 U F R B2 D B' L D' R2 D F2 B2 L2 U F2 D' R2 F2", front: "green", way: "D R' L' F D L", from: 1, to: 6 },
  },
  bottom: {
    shown: { scramble: "U' B R F2 U2 R' B' R' B L' D R2 D' R2 L2 F2 R2 U' R2 U R2", front: "green", way: "L2 D' R' F D' L", from: 1, to: 3 },
    along: { scramble: "F D B' L' B' R' U F D2 R F2 U F2 U' F2 D B2 D2 L2 U' R2", front: "green", way: "D F U' D L F'", from: 0, to: 6 },
  },
};

export interface LessonExample {
  /** The cube at the beginning, for the hold `frame`. */
  state: State;
  frame: Frame;
  tokens: string[];
  /** Said before the first turn, and after each. */
  texts: string[];
  /** The sides whose edges are in colour, before each turn and after the last. */
  lit: string[][];
}

/** The example for somebody with `bottom` down: the same places, in their colours. */
export function lessonExample(idea: DrillIdea, which: "shown" | "along", bottom: Parameters<typeof frameForBottom>[0]): LessonExample {
  const e = EXAMPLES[idea][which];
  const white = frameForBottom("U");
  // Yellow on top and green in front: orange is at the right.
  const written = e.front === "green" ? white : rotatedFrame(white, "y");
  const frame = frameForBottom(bottom);
  const all = e.way.split(" ");
  const held = applyMoves(reframe(applyMoves(solvedState(), e.scramble), written), all.slice(0, e.from).join(" "));
  const tokens = all.slice(e.from, e.to);
  const moves = parseTokens(tokens);
  const names = edgeNames(frame);
  const start = readCross(held)!;
  const states: CrossState[] = [start];
  for (const m of moves) states.push(turn(states.at(-1)!, m));
  const turns = ideaTurns(start, moves, idea);
  const lit = states.map((s, i) => {
    // The one that is coming up, or was last.
    const t = turns.find((x) => (idea === "along" ? lastOf(states, x.with!) : x.inAt + 1) >= i + (i < moves.length ? 1 : 0)) ?? turns.at(-1)!;
    const edges = idea === "along" ? [t.edge, t.with!] : [t.edge, ...EDGES.filter((x) => x !== t.edge && sideTurns(s[x]) === 0)];
    return edges.map((x) => CROSS_SIDES[x]);
  });
  const [first] = turns;
  const before = idea === "along" ? `${capital(names[first.with!])} lies wrong: its ${names[first.with!].split("-")[0]} is on a side, so it needs two turns.` : `${capital(names[first.edge])} is one turn from the bottom, but its place is not under it.`;
  return { state: unreframe(held, frame), frame, tokens, texts: [before, ...moves.map((_, i) => turnText(start, moves, i, names))], lit };
}
/** After how many turns an edge is in for good. */
const lastOf = (states: readonly CrossState[], e: number) => {
  let i = states.length - 1;
  while (i > 0 && sideTurns(states[i - 1][e]) === 0) i--;
  return i;
};
