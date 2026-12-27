/**
 * The F2L cases without a good solution: what the turns show, and the way to
 * do it (practice/F2lWay). One button for all of them: they are practised
 * mixed and come back over the days (logic/f2lDrills/schedule), so each says
 * when it is next.
 */

import { SLOT_WORDS } from "../../logic/f2lPatterns/held";
import type { WeakCase } from "../../logic/f2lPatterns/patterns";
import { weakCounts, weakText } from "../../logic/f2lPatterns/words";
import { comingText } from "../../logic/f2lDrills/words";
import type { Schedule } from "../../logic/f2lDrills/schedule";
import { f2lSchedule } from "../../services/f2lCases";
import { More, PRIMARY } from "../coach/parts";
import { F2lWay } from "../practice/F2lWay";
import { HowTo, PracticeButton } from "../practice/HowTo";
import { Named } from "../practice/Named";

const FIRST = 3;
const HOW = { id: "case-long", kind: "f2l" } as const;

/** `main`: its button is the page's. */
export function WeakCases({ weak, main }: { weak: readonly WeakCase[]; main: boolean }) {
  const plan = f2lSchedule();
  const one = (w: WeakCase) => <Weak key={w.caseId} weak={w} plan={plan} />;
  return (
    <>
      <div className="flex flex-col gap-3">
        <PracticeButton how={HOW} why={weakText(weak[0])} part="f2l_turn" className={main ? PRIMARY : undefined} />
        <HowTo how={HOW} />
      </div>
      <ul className="flex flex-col gap-8">{weak.slice(0, FIRST).map(one)}</ul>
      {weak.length > FIRST && (
        <More label={`${weak.length - FIRST} more`}>
          <ul className="flex flex-col gap-8 pt-3">{weak.slice(FIRST).map(one)}</ul>
        </More>
      )}
    </>
  );
}

function Weak({ weak: w, plan }: { weak: WeakCase; plan: Schedule }) {
  const next = comingText(plan, w);
  return (
    <li>
      <F2lWay
        caseId={w.caseId}
        slot={w.slot}
        weak={w}
        head={
          <div className="flex flex-col gap-0.5">
            <h3 className="text-[18px] font-semibold text-gray-100"><Named>{w.held ? `${w.caseId}, ${SLOT_WORDS[w.slot]}` : w.caseId}</Named></h3>
            <p className="max-w-prose text-[15px] text-gray-200"><Named>{weakText(w)}</Named></p>
            <p className="max-w-prose text-[15px] text-gray-400">
              {weakCounts(w)} {next}
            </p>
          </div>
        }
      />
    </li>
  );
}
