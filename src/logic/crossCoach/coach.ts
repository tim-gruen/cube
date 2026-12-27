/**
 * The solution coach: from a cross to the few solutions worth learning,
 * easiest first, cut into steps and with reasons. Pure but for the solver it
 * is handed (the app's worker; services/crossCoach.ts).
 *
 * Every solution up to one move over the optimum is scored with each of the
 * four sides in front, and only then cut to the limit. Choosing the front
 * costs nothing in inspection and is the strongest tool there is: 88 % of
 * crosses have an optimal solution without B then, against 44 % with the
 * front fixed (docs/coach/01-research.md, section 5). A solution that wants
 * another front than the one asked for says so (`frame`, `front`) and is
 * lettered for it.
 *
 * The easiest of the optimal solutions is always among those returned (given
 * room), to compare with. A longer one comes before it only when it is
 * noticeably easier: one more move is a certain cost, and a smaller difference
 * is below what the finger model can tell.
 */

import { type Frame, FRAMES, type State, reframe } from "@wodzik/cubecore/core";
import { type CrossSolver, crossCandidates, distinctSolutions, pacer } from "./candidates";
import { B, faceOf, tokensOf } from "./crossModel";
import { NOTICEABLE, type YTurn, Y_TURNS, afterRotation, effortOf } from "./effort";
import { ideaTurns } from "../crossTraining/ideaDrill";
import { type Judged, reasonsFor } from "./reasons";
import { colourName, edgeNames, edgeSteps, solutionSteps } from "./steps";
import type { CoachOptions, CoachedSolution } from "./types";

export const DEFAULT_LIMIT = 5;

/** The frame after turning the whole cube held in `frame`. */
export function rotatedFrame(frame: Frame, rotation: YTurn): Frame {
  const front = { y: "R", y2: "B", "y'": "L" } as const;
  return FRAMES.find((f) => f.face.D === frame.face.D && f.face.F === frame.face[front[rotation]])!;
}

interface Ranked {
  /** Lettered for the frame asked for. */
  moves: number[];
  /** The whole-cube turn to make first (null: hold it as asked), and the moves lettered for it. */
  rotation: YTurn | null;
  turned: number[];
  effort: number;
  regrips: number;
}

/** One idea in its possible orders and with any front: the way that turns best. Another front has to be worth it. */
function easiestWay(group: readonly number[][]): Ranked {
  const ways = (rotation: YTurn | null) =>
    group.map((moves): Ranked => {
      const turned = rotation ? afterRotation(moves, rotation) : moves;
      return { moves, rotation, turned, ...effortOf(turned) };
    });
  const best = (list: Ranked[]) => list.reduce((a, b) => (b.effort < a.effort ? b : a));
  const held = best(ways(null));
  const other = best(Y_TURNS.flatMap(ways));
  return other.effort <= held.effort - NOTICEABLE ? other : held;
}

/** [] when the cross is already solved or `state` is not one the coach reads (centres moved). */
export async function coachCrossWith(solver: CrossSolver, state: State, frame: Frame, options: CoachOptions = {}): Promise<CoachedSolution[]> {
  options.signal?.throwIfAborted();
  const limit = Math.floor(options.limit ?? DEFAULT_LIMIT);
  if (limit < 1) return [];
  const found = await crossCandidates(reframe(state, frame), solver, options);
  if (!found?.solutions.length) return [];
  const { start, optimal } = found;

  const pace = pacer(options.signal);
  const ranked: Ranked[] = [];
  for (const group of await distinctSolutions(start, found.solutions, options.signal)) {
    await pace();
    ranked.push(easiestWay(group));
  }
  ranked.sort((a, b) => a.effort - b.effort || a.moves.length - b.moves.length || a.moves.join().localeCompare(b.moves.join()));
  const shortest = ranked.find((r) => r.moves.length === optimal)!;
  if (shortest !== ranked[0] && shortest.effort - ranked[0].effort < NOTICEABLE) {
    ranked.splice(ranked.indexOf(shortest), 1);
    ranked.unshift(shortest);
  }
  const list = ranked.slice(0, limit);
  if (limit > 1 && !list.includes(shortest)) list[list.length - 1] = shortest;

  const names = edgeNames(frame);
  const usesB = (moves: readonly number[]) => moves.some((m) => faceOf(m) === B);
  const judge = (r: Ranked): Judged => ({
    moves: r.turned,
    over: r.moves.length - optimal,
    effort: r.effort,
    regrips: r.regrips,
    steps: edgeSteps(start, r.moves),
    along: ideaTurns(start, r.moves, "along").length > 0,
    front: r.rotation ? { colour: colourName(rotatedFrame(frame, r.rotation).face.F), avoidsB: usesB(r.moves) && !usesB(r.turned) } : null,
  });
  const judged = list.map(judge);
  const reference = judged[list.indexOf(shortest)] ?? judge(shortest);
  return list.map((r, i) => {
    const tokens = tokensOf(r.turned);
    const solution: CoachedSolution = {
      tokens,
      alg: tokens.join(" "),
      moves: tokens.length,
      over: tokens.length - optimal,
      effort: r.effort,
      reasons: reasonsFor(judged[i], judged, reference, names),
      steps: solutionSteps(start, r.moves, frame),
    };
    if (r.rotation) {
      solution.frame = rotatedFrame(frame, r.rotation);
      solution.front = colourName(solution.frame.face.F);
    }
    return solution;
  });
}
