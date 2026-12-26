/**
 * What the solution coach says about one way to solve the cross (contract:
 * docs/coach/00-roadmap.md, workstream E). Plain data: safe to store or post.
 */

import type { Frame } from "@wodzik/cubecore/core";

export interface SolutionStep {
  /** Token range [from, to) in `tokens`. */
  from: number;
  to: number;
  /** "White-red edge in", "White-blue and white-orange in". */
  label: string;
}

export interface CoachedSolution {
  /**
   * Moves as the cube is held (cross on D), one token a move: lettered for
   * `frame` when it is there, else for the frame the coach was asked with.
   * Valid from the state viewed in that frame.
   */
  tokens: string[];
  alg: string;
  moves: number;
  /** Moves above the optimum (0 = optimal). */
  over: number;
  /** Ease of planning and turning: lower is easier. A rule of thumb (effort.ts), not a measurement. */
  effort: number;
  /** Short reasons: "no B or L moves", "one more move, but all R U F". */
  reasons: string[];
  steps: SolutionStep[];
  /**
   * How to hold the cube for `tokens`, when another front than the one asked
   * for is clearly easier: turn the whole cube before starting. Not a leading
   * "y" in `tokens`: a smart cube never reports one, and it is no move.
   */
  frame?: Frame;
  /** The colour in front in `frame`, lower case ("blue"). Set together with it. */
  front?: string;
}

export interface CoachOptions {
  /** Moves over the optimum to look at: 0 or 1 (default 1; more is read as 1). */
  slack?: number;
  /** Solutions returned (default 5). */
  limit?: number;
  signal?: AbortSignal;
}
