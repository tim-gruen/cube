/**
 * What the solution coach says about one way to solve the cross (contract:
 * docs/coach/00-roadmap.md, workstream E). Plain data: safe to store or post.
 */

export interface SolutionStep {
  /** Token range [from, to) in `tokens`. */
  from: number;
  to: number;
  /** "White-red edge in", "White-blue and white-orange in". */
  label: string;
}

/**
 * The same solution with another side in front, chosen in inspection. Kept
 * apart from `tokens` rather than written as a leading "y": a rotation is not
 * a turn, so a smart cube never reports it and it must not count as a move.
 * To play it, use FRAMES[frameId] in place of the frame asked for; the
 * solution's `steps` hold for these tokens too (same turns, other letters).
 */
export interface OtherFront {
  rotation: "y" | "y'" | "y2";
  /** cubecore Frame id of the cube held that way. */
  frameId: number;
  /** Colour then in front, lower case ("red"). */
  colour: string;
  tokens: string[];
  alg: string;
  effort: number;
}

export interface CoachedSolution {
  /** Moves as the cube is held (cross on D), one token a move. */
  tokens: string[];
  alg: string;
  moves: number;
  /** Moves above the optimum (0 = optimal). */
  over: number;
  /** Ease of turning: lower is easier. A rule of thumb (effort.ts), not a measurement. */
  effort: number;
  /** Short reasons: "no B or L moves", "one more move, but all R U F". */
  reasons: string[];
  steps: SolutionStep[];
  /** Only when holding the cube with another side in front makes it clearly easier. */
  otherFront?: OtherFront;
}

export interface CoachOptions {
  /** Moves over the optimum to look at: 0 or 1 (default 1; more is read as 1). */
  slack?: number;
  /** Solutions returned (default 5). */
  limit?: number;
  signal?: AbortSignal;
}
