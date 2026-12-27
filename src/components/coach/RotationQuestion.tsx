/**
 * Asked once, on the coach's page: whether solves count cube rotations. Only
 * a cube that knows how it is held can, so nobody is asked before one is
 * connected, and either answer is the last word (Settings has it, too).
 */

import { useRotationCounting } from "../../hooks/useRotationCounting";
import { PRACTICE_BUTTON } from "../practice/HowTo";
import { QUIET } from "./parts";

export function RotationQuestion() {
  const { ask, setAppOn } = useRotationCounting();
  if (!ask) return null;
  return (
    <section className="flex flex-wrap items-center gap-x-6 gap-y-3" data-testid="ask-rotations">
      <p className="max-w-[46ch] text-lg leading-snug text-pretty text-gray-200">Count when you turn the whole cube in a solve? Then the coach sees which pairs you had to look for at the back.</p>
      <div className="flex items-center gap-2">
        <button className={PRACTICE_BUTTON} onClick={() => setAppOn(true)}>
          Yes
        </button>
        <button className={QUIET} onClick={() => setAppOn(false)}>
          No
        </button>
      </div>
    </section>
  );
}
