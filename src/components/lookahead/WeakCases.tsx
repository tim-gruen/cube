/**
 * The F2L cases that cost the solver turns or time: what the turns show, the
 * way to do it (practice/F2lWay) and the drill for it.
 */

import { SLOT_WORDS } from "../../logic/f2lPatterns/held";
import type { WeakCase } from "../../logic/f2lPatterns/patterns";
import { weakCounts, weakHow, weakText } from "../../logic/f2lPatterns/words";
import { More } from "../coach/parts";
import { F2lWay } from "../practice/F2lWay";
import { PracticeButton } from "../practice/HowTo";

const FIRST = 3;

export function WeakCases({ weak }: { weak: readonly WeakCase[] }) {
  const one = (w: WeakCase) => <Weak key={w.caseId} weak={w} />;
  return (
    <>
      <ul className="flex flex-col gap-8">{weak.slice(0, FIRST).map(one)}</ul>
      {weak.length > FIRST && (
        <More label={`${weak.length - FIRST} more`}>
          <ul className="flex flex-col gap-8 pt-3">{weak.slice(FIRST).map(one)}</ul>
        </More>
      )}
    </>
  );
}

function Weak({ weak: w }: { weak: WeakCase }) {
  return (
    <li>
      <F2lWay
        caseId={w.caseId}
        slot={w.slot}
        weak={w}
        head={
          <div className="flex flex-col gap-0.5">
            <h3 className="text-[18px] font-semibold text-gray-100">{w.held ? `${w.caseId}, ${SLOT_WORDS[w.slot]}` : w.caseId}</h3>
            <p className="max-w-prose text-[15px] text-gray-200">{weakText(w)}</p>
            <p className="max-w-prose text-[15px] text-gray-400">{weakCounts(w)}</p>
          </div>
        }
        action={<PracticeButton how={weakHow(w)} why={weakText(w)} part={w.why === "late" ? "f2l_wait" : w.why === "wasted" ? "mistakes" : "f2l_turn"} />}
      />
    </li>
  );
}
