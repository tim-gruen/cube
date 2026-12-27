/**
 * What the coach adds under a verdict, so that the two never disagree: after
 * "4 moves longer than needed" he talks about length, not ease; and a way is
 * only called good after a miss when it is said what was not.
 */

import type { CoachedSolution, CrossComparison } from "../../services/crossCoach";

export interface CoachSays {
  text: string | null;
  /** Small, above the solution. */
  caption: string | null;
  solution: CoachedSolution | null;
}

export interface Judgement {
  /** The attempt missed the mark. */
  missed: boolean;
  /** It had more moves over the shortest way than the mark allows. */
  long: boolean;
  /** The verdict has already said the one thing to do: no second piece of advice. */
  told: boolean;
}

const count = (n: number) => `${n} ${n === 1 ? "move" : "moves"}`;

export function coachSays(c: CrossComparison, solutions: readonly CoachedSolution[], j: Judgement): CoachSays {
  const closest = solutions[c.closest];
  if (j.long) {
    const extra = c.moves - closest.moves;
    if (c.divergedAt === null && extra > 0) {
      return { text: `The way itself was right. Without the ${extra === 1 ? "extra move" : `${extra} extra moves`} it takes ${closest.moves}. Say each turn with its direction in your head before you start.`, caption: null, solution: null };
    }
    // His sentence is about the closest one; when he thinks yours was as easy, or that one is no shorter, the shortest is what there is to show.
    const shown = c.right || extra <= 0 ? solutions.reduce((a, b) => (b.moves < a.moves ? b : a)) : closest;
    const text = shown !== closest || c.right || j.told ? null : c.advice;
    return { text, caption: text ? null : `${count(shown.moves)} ${shown.moves === 1 ? "is" : "are"} enough`, solution: shown };
  }
  if (c.right) return { text: j.missed ? "The way itself was good: keep it." : c.advice, caption: null, solution: null };
  const same = c.divergedAt === null;
  const solution = same ? solutions[0] : closest;
  // "Your solution works; … should be easier" would only say the solution twice.
  if (!same && !j.told) return { text: c.advice, caption: null, solution };
  return { text: null, caption: `An easier way: ${solution.reasons.length ? solution.reasons.join(", ") : count(solution.moves)}`, solution };
}
