/**
 * After an F2L with a pair that took too many turns: that pair, a way that
 * takes fewer, why it is shorter, and the position to do it three times
 * (PairRun). Then the next F2L comes by itself.
 */

import { useMemo } from "react";
import { type PairRead, whyShorter } from "../../logic/f2lDrills/read";
import { pairTask } from "../../logic/f2lDrills/run";
import { type F2lResultText, lessonHead } from "../../logic/f2lDrills/words";
import { ResultLine } from "./F2lResult";
import { PairRun } from "./PairRun";
import { Named } from "../practice/Named";

export interface LessonRequest {
  pair: PairRead;
  /** Pairs in that F2L. */
  of: number;
  result: F2lResultText;
}

export function Lesson({ pair, of, result, onEnd }: LessonRequest & { onEnd: (right: boolean) => void }) {
  const task = useMemo(() => pairTask(pair.hold, pair.slot, pair.way!), [pair]);
  const why = useMemo(() => whyShorter({ ...pair, way: pair.way! }), [pair]);
  return (
    <PairRun task={task} skip="Next scramble" onEnd={(run) => onEnd(!run.skipped)}>
      <ResultLine result={result} />
      <h2 className="mt-5 max-w-[42ch] text-balance text-[28px] font-semibold leading-tight text-white" data-testid="lesson">
        {lessonHead(pair, of)}
      </h2>
      {why && <p className="mt-1 max-w-[44ch] text-[22px] leading-snug text-gray-200"><Named>{why}</Named></p>}
    </PairRun>
  );
}
