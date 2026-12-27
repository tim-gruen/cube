/** An example solve: plain data, so that it can come from a worker. */

import type { PairSlot } from "../lookahead/turns";

export interface ExampleStep {
  kind: "cross" | "pair" | "oll" | "pll" | "auf";
  /** The pair, with the cross down in the solve's frame. */
  slot?: PairSlot;
  /** Its two colours, lower case. */
  colours?: [string, string];
  /** "F2L 25", "OLL 27", "T". */
  caseId?: string;
  /** Turns of the cube, letters of the solve's frame. */
  tokens: string[];
  /** As it is turned, with wide turns and rotations. */
  written: string;
  /** Why, in one sentence. */
  reason: string;
}
export interface ExampleSolve {
  /** FRAMES id: how the cube is held, cross down. */
  frameId: number;
  steps: ExampleStep[];
}
/** A way to solve the cross, to go on from (crossCoach). */
export interface CrossWay {
  tokens: string[];
  frameId: number;
  effort: number;
  /** "no B or L moves". */
  reasons: string[];
}
type ByCase = Record<"oll" | "pll", Record<string, string>>;
/** By case name, as written: those the solver really uses, and what to show for the other cases. */
export interface LastLayerAlgs extends ByCase {
  usual?: ByCase;
}
/** Turns of all steps. */
export const turnsOf = (e: ExampleSolve): number => e.steps.reduce((a, s) => a + s.tokens.length, 0);
