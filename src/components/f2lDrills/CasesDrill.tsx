/**
 * F2L cases without a good solution, until they have one: each comes on the
 * cube without a word, among others that are no trouble. Put in the short
 * way, the next one comes. If not, the way is shown and done three times
 * (PairRun). Which case comes when is logic/f2lDrills/schedule's.
 */

import { PAGE, SCREEN } from "../practice/layout";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Face } from "@wodzik/cubecore/core";
import { useF2lPatterns } from "../../hooks/useF2lPatterns";
import { useSmartCubeConnection } from "../../hooks/useSmartCube";
import { F2L_WAYS } from "../../logic/f2lPatterns/cases";
import { type Outcome, type PairTask, type Run, caseTask, turnsMade } from "../../logic/f2lDrills/run";
import { type Asked, type CaseItem, itemKey, nextCase } from "../../logic/f2lDrills/schedule";
import { comingText, turnsText } from "../../logic/f2lDrills/words";
import type { PairSlot } from "../../logic/lookahead/turns";
import { frameForBottom } from "../../logic/trainerCatalog";
import { f2lSchedule, saveCaseTry } from "../../services/f2lCases";
import { goodWay } from "../../services/f2lPatterns";
import { coachProgressChanged } from "../../services/coachPlan";
import { NoCube } from "../crossTraining/NoCube";
import { GoOnLine, SessionLine } from "../practice/SessionLine";
import { PairRun } from "./PairRun";
import { Named } from "../practice/Named";

const SLOTS: PairSlot[] = ["FR", "FL", "BR", "BL"];
const ALL: CaseItem[] = Object.keys(F2L_WAYS.FR).flatMap((caseId) => SLOTS.map((slot) => ({ caseId, slot })));

interface Now {
  item: CaseItem;
  task: PairTask;
  again: boolean;
  n: number;
}

/** `first`: the case it was opened for. */
export function CasesDrill({ block, bottom, first }: { block: string | null; bottom: Face; first: CaseItem | null }) {
  const cube = useSmartCubeConnection();
  const read = !useF2lPatterns().reading;
  const [now, setNow] = useState<Now | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const session = useRef<Asked[]>([]);
  const nowRef = useRef<Now | null>(null);

  const next = useCallback(() => {
    const s = f2lSchedule();
    const due: CaseItem[] = [...(first ? [first] : []), ...s.due.filter((d) => !first || itemKey(d) !== itemKey(first))];
    const known = new Set([...due, ...s.coming].map((x) => x.caseId));
    const others = ALL.filter((x) => !known.has(x.caseId));
    const frame = frameForBottom(bottom);
    for (let k = 0; k < 10; k++) {
      const pick = nextCase(session.current, due, others);
      const task = pick && caseTask(frame, pick.item.caseId, pick.item.slot, goodWay);
      if (pick && !task) {
        // not a case the app can set up: passed over
        session.current = [...session.current, { ...pick.item, ok: true }];
        continue;
      }
      nowRef.current = pick && { item: pick.item, task: task!, again: pick.again, n: session.current.length + 1 };
      return setNow(nowRef.current);
    }
  }, [bottom, first]);
  // Once, when it is known which cases need it.
  useEffect(() => {
    if (read && !nowRef.current) next();
  }, [read, next]);

  const tried = useCallback((o: Outcome, run: Run) => {
    const c = nowRef.current!;
    // the first go says how well it is known, those after it are the lesson
    if (run.tries !== 1) return;
    // "Right" about the case before has no place over one that went wrong
    if (run.phase !== "done") setSaid("");
    session.current = [...session.current, { ...c.item, ok: o.how === "right" }];
    saveCaseTry(c.item, c.task.frame, c.task.way, o, c.again);
    // one that went wrong is told when it has been turned right: the coach's session leaves this page with the last of a block
    if (run.phase === "done") coachProgressChanged();
  }, []);
  const ended = useCallback(
    (run: Run) => {
      const c = nowRef.current!;
      const well = run.tries === 1 && run.last?.how === "right";
      setSaid(run.skipped ? null : `${well ? `Right, ${turnsText(turnsMade(run.task, run.last!))}.` : "Three times right."} ${comingText(f2lSchedule(), c.item)}`.trim());
      // left out: not asked again now
      if (!run.tries) session.current = [...session.current, { ...c.item, ok: true }];
      next();
      if (!well && run.tries) coachProgressChanged();
    },
    [next]
  );

  const connected = !!cube?.connected;
  const line = (
    <>
      <p className="min-h-8 text-[22px] leading-snug text-gray-200" role="status">
        <Named>{said ?? (block ? "" : "F2L cases, mixed. Only the turns count.")}</Named>
      </p>
      {now?.again && <p className="mt-1 text-[18px] text-gray-400">You had this one a moment ago.</p>}
    </>
  );
  return (
    <div className={`${PAGE} ${SCREEN} pb-4 text-white`} data-testid="cases-drill" data-case={now ? itemKey(now.item) : ""}>
      {block ? <SessionLine block={block} /> : <GoOnLine trainer="f2l" />}
      <div className="mt-6 flex flex-1 flex-col">
        {!connected ? (
          <NoCube lost={null} virtual={false} error={cube?.error ?? null} onConnect={() => void cube?.connect()} />
        ) : !now ? (
          <p className="text-[22px] text-gray-200">{read ? "No case left for today." : "Looking for the cases that need it."}</p>
        ) : (
          <PairRun key={now.n} task={now.task} test skip="Skip" known={!!block && now.n > 1} onTry={tried} onEnd={ended} last={block && line}>
            {!block && line}
          </PairRun>
        )}
      </div>
    </div>
  );
}
