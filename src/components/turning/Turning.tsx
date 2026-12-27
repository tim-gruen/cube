/** On the Coach page: whether one of the user's fingertricks is slow, and the way to the drill. */

import type { Finding } from "../../logic/coach/findings";
import { openTurns } from "../../services/drillNav";
import { useTurning } from "../../services/turning";
import { FindingList } from "../coach/Findings";
import { Fold } from "../coach/parts";
import { PRACTICE_BUTTON } from "../practice/HowTo";

/** Fewer say nothing about anybody's fingers. */
const ENOUGH = 40;

export const isTurning = (f: Finding) => f.id.startsWith("fingers:");

/** `findings`: the coach's about turning. */
export function Turning({ findings }: { findings: readonly Finding[] }) {
  const { ready, report } = useTurning();
  if (!ready) return null;
  const enough = !!report && report.used >= ENOUGH;
  return (
    <Fold title="Your fingertricks" line={findings[0]?.title ?? (enough ? "None is clearly slower than the rest" : "Too few solves so far")}>
      {findings.length ? (
        <FindingList findings={findings} />
      ) : (
        <p className="max-w-prose text-lg text-gray-200">
          {enough
            ? `In ${report.used} solves and drills, no short sequence of turns is clearly slower than the rest of your turning.`
            : "There are too few solves yet in which it is known how you held the cube. Switch on Count rotations in the settings, and solve on."}
        </p>
      )}
      <div>
        <button className={PRACTICE_BUTTON} onClick={() => openTurns()}>
          {findings.length ? "Choose the turns yourself" : "Practise a fingertrick"}
        </button>
      </div>
    </Fold>
  );
}
