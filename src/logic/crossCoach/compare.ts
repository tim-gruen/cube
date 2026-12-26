/**
 * The user's own cross beside the coached ones: which of them it was closest
 * to, where the two parted, and one sentence of advice.
 *
 * Compared by position, not by letters: two independent turns made in the
 * other order are still the same way. A turn taken straight back does not
 * count as leaving it, but does count as a move.
 */

import { type Frame, type State, parseAlg, reframe, transformMoves } from "@wodzik/cubecore/core";
import { heldMoves } from "../frameView";
import { collapseIdenticalMoves } from "../moveReduction";
import { type CrossState, TOKENS, crossKey, faceOf, isCrossDone, moveIndex, readCross, turn } from "./crossModel";
import { NOTICEABLE, effortOf } from "./effort";
import { type EdgeStep, edgeNames, edgeSteps, listed } from "./steps";
import type { CoachedSolution } from "./types";

export interface CrossComparison {
  /** Index in the coached solutions of the one closest to the user's way. */
  closest: number;
  /**
   * Index in the user's moves (as given) of the first that left it; their
   * length when they stopped on the way. Null: they turned that solution.
   */
  divergedAt: number | null;
  /** Token index in the closest solution where the two part. */
  solutionFrom: number;
  /** The user's moves, repeats of a quarter turn counted as one. */
  moves: number;
  /** Did the user's moves finish the cross? */
  solved: boolean;
  /** Index of the solution `advice` is about; null when there is nothing to change. */
  better: number | null;
  /** One plain sentence. */
  advice: string;
}

/** Quarter turns joined and turns taken back removed; `raw`: index of each turn's first move. */
function joined(moves: readonly number[]): { move: number; raw: number }[] {
  const out: { face: number; quarters: number; raw: number }[] = [];
  moves.forEach((m, raw) => {
    const face = faceOf(m);
    const quarters = (m % 3) + 1;
    let i = out.length - 1;
    if (i > 0 && Math.abs(out[i].face - face) === 3) i--; // R L R is R2 L
    if (i >= 0 && out[i].face === face) {
      out[i].quarters = (out[i].quarters + quarters) % 4;
      if (!out[i].quarters) out.splice(i, 1);
    } else out.push({ face, quarters, raw });
  });
  return out.map((t) => ({ move: t.face * 3 + t.quarters - 1, raw: t.raw }));
}

function path(start: CrossState, moves: readonly number[]): number[] {
  let at = start;
  return [crossKey(at), ...moves.map((m) => crossKey((at = turn(at, m))))];
}

/** How many steps in a row, from the first, bring in the same edges. */
function sameIdea(a: readonly EdgeStep[], b: readonly EdgeStep[]): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n].arrive.length && a[n].arrive.join() === b[n].arrive.join()) n++;
  return n;
}

const countOf = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/**
 * `moves`: the user's turns as the cube reports them (physical faces, like
 * `state` and TrainerAttempt.moves), not re-lettered for `frame`; face turns
 * only. `solutions`: from coachCross for the same state and frame. Null when
 * there is nothing to compare.
 */
export function compareWithCoached(state: State, frame: Frame, moves: readonly string[], solutions: readonly CoachedSolution[]): CrossComparison | null {
  const start = readCross(reframe(state, frame));
  if (!start || !moves.length || !solutions.length) return null;
  const physical = parseAlg(moves.join(" "));
  const own = joined(heldMoves(physical, frame).map(moveIndex));
  const ownMoves = own.map((t) => t.move);
  const ownPath = path(start, ownMoves);
  const ownSteps = edgeSteps(start, ownMoves);
  const solved = isCrossDone(ownMoves.reduce(turn, start));
  const count = collapseIdenticalMoves([...moves]).length;

  // The longest way together; then the most edges brought in the same order; then the easier one.
  const rated = solutions.map((s, i) => {
    // A solution may be lettered for another front: compare in the letters of `frame`.
    const theirs = heldMoves(transformMoves(parseAlg(s.alg), s.frame ?? frame), frame).map(moveIndex);
    const theirPath = path(start, theirs);
    let shared = Math.min(theirs.length, ownMoves.length);
    while (theirPath[shared] !== ownPath[shared]) shared--;
    return { i, theirs, shared, idea: sameIdea(edgeSteps(start, theirs), ownSteps) };
  });
  const near = rated.reduce((a, b) => (b.shared > a.shared || (b.shared === a.shared && b.idea > a.idea) ? b : a));
  const closest = solutions[near.i];
  const same = near.shared === near.theirs.length;
  // Which front the user held is not known here: give them the benefit of the closest solution's.
  const inFront = (s: CoachedSolution) => joined(heldMoves(physical, s.frame ?? frame).map(moveIndex)).map((t) => t.move);
  const effort = Math.min(effortOf(ownMoves).effort, effortOf(inFront(closest)).effort);
  const keep = solved && effort - solutions[0].effort < NOTICEABLE;
  const divergedAt = same ? null : near.shared < own.length ? own[near.shared].raw : moves.length;
  return {
    closest: near.i,
    divergedAt,
    solutionFrom: near.shared,
    moves: count,
    solved,
    better: keep ? null : same ? 0 : near.i,
    advice: advise(),
  };

  function advise(): string {
    const best = solutions[0];
    const front = (s: CoachedSolution) => (s.front ? ` with ${s.front} in front` : "");
    if (keep) {
      if (count > ownMoves.length) return `Your way was right; turned without the extra moves it is ${countOf(ownMoves.length, "move")}.`;
      return near.i === 0 && same ? "You turned the easiest solution: nothing to change." : "Your solution is about as easy as the best one: keep it.";
    }
    if (same) return `Your solution works; ${best.alg}${front(best)} should be easier.`;

    const step = edgeSteps(start!, near.theirs).find((s) => near.shared < s.to)!;
    const turns = closest.tokens.slice(near.shared, step.to).join(" ");
    const instead = near.shared < own.length ? ` instead of ${TOKENS[inFront(closest)[near.shared]]}` : "";
    const names = edgeNames(frame);
    const goal = step.arrive.length ? `to bring ${listed(step.arrive.map((e) => names[e]))} in` : "to line the cross up";
    const saved = count - closest.moves;
    const gain = !solved ? "" : saved > 0 ? `: ${countOf(saved, "move")} fewer in all` : effort - closest.effort >= NOTICEABLE ? ": easier in all" : "";
    if (near.shared === 0) return `Start with ${turns}${front(closest)}${instead} ${goal}${gain}.`;
    return `After your first ${near.shared === 1 ? "move" : `${near.shared} moves`}, turn ${turns}${instead}${closest.front ? ` (${closest.front} in front)` : ""} ${goal}${gain}.`;
  }
}
