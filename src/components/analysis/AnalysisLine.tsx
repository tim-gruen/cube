/**
 * AnalysisLine — the solve as a line (components/SolveLine) that is also the
 * way through its replay: press or drag anywhere and the cube is as it was at
 * that moment. In a gap that is the position the solver was looking at, and
 * the gap says how long it was. Under it the stages with their times and what
 * the goal allows; a stage takes the replay to its start.
 *
 * Keys are the replay's own (player/usePlayerKeys), so the line has none.
 */

import { type PointerEvent, useMemo, useRef, useState } from "react";
import { LEVEL_TARGETS, type Level, type LevelTargets } from "../../logic/insights/levels";
import { lineScale, solveLineParts } from "../../logic/insights/solveLineParts";
import type { Takeaway } from "../../logic/insights/takeaway";
import type { SolveFacts } from "../../logic/insights/types";
import { stagesOf } from "../../logic/insights/solveStages";
import { formatTime } from "../../logic/statistics";
import type { TurnStop } from "../../logic/turnSnap";
import type { SolveRecord } from "../../types/solve";
import { holdDrag } from "../dragGuard";
import { SolveLine } from "../SolveLine";
import { shadesOf, stageGroupLabel } from "../stageGroups";
import { Named } from "../practice/Named";

const HEIGHT = 40;

interface AnalysisLineProps {
  record: SolveRecord;
  facts: SolveFacts;
  level: Level;
  /** The gap the takeaway is about. */
  span: Takeaway["span"];
  turns: readonly TurnStop[];
  /** The moment the replay shows (raw ms); null: its start. */
  playheadMs: number | null;
  onSeek: (ms: number) => void;
  onStage: (unit: string) => void;
}

export function AnalysisLine({ record, facts, level, span, turns, playheadMs, onSeek, onStage }: AnalysisLineProps) {
  const bar = useRef<HTMLDivElement>(null);
  const release = useRef<(() => void) | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const goalMs = level * 1000;
  const scaleMs = lineScale(goalMs, record.timeMs);
  const parts = useMemo(
    () => solveLineParts(record, facts, shadesOf, picked === null ? span : { wait: true, toMove: picked }, { goalMs, scaleMs }),
    [record, facts, span, picked, goalMs, scaleMs]
  );
  const stages = useMemo(() => stagesOf(facts.units), [facts]);
  const goals = record.method === "CFOP" ? LEVEL_TARGETS[level] : null;
  const at = (ms: number) => `${(Math.min(ms, scaleMs) / scaleMs) * 100}%`;

  const go = (e: PointerEvent) => {
    const r = bar.current!.getBoundingClientRect();
    const ms = Math.min(record.timeMs, (Math.min(Math.max(e.clientX - r.left, 0), r.width) / r.width) * scaleMs);
    const gap = parts.find((p) => !p.colour && ms >= p.from && ms < p.to);
    setPicked(gap ? record.moves.findIndex((m) => m.relativeMs > gap.from) : null);
    // the last turn made by then
    onSeek(turns.filter((t) => t.ms <= ms).at(-1)?.ms ?? 0);
  };
  const end = () => {
    release.current?.();
    release.current = null;
  };

  return (
    <div data-now="line">
      <div className="relative">
        <SolveLine parts={parts} goalMs={goalMs} scaleMs={scaleMs} height={HEIGHT} description={`${formatTime(record.timeMs / 1000)} s against a goal of ${level} s`} />
        <div
          ref={bar}
          title="Take the replay here"
          className="drag-surface absolute inset-x-0 bottom-0 cursor-pointer touch-none"
          style={{ height: HEIGHT }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            end();
            release.current = holdDrag();
            go(e);
          }}
          onPointerMove={(e) => release.current && go(e)}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={end}
        >
          {playheadMs !== null && <div className="pointer-events-none absolute -inset-y-1 -ml-[1.5px] w-[3px] rounded-full bg-white shadow-[0_0_0_2px_var(--color-gray-900)] after:absolute after:-bottom-1.5 after:-left-[4.5px] after:size-3 after:rounded-full after:bg-white" style={{ left: at(playheadMs) }} />}
        </div>
      </div>
      <div className="mt-2 flex" style={{ width: at(record.timeMs) }}>
        {stages.map((s) => {
          const goal = goals?.[s.group as keyof LevelTargets];
          return (
            <button key={s.group} onClick={() => onStage(s.unit)} title="Take the replay to its start" className="min-h-11 min-w-max shrink-0 pr-3 text-left text-[15px] leading-snug text-gray-400 hover:text-white" style={{ flex: `${Math.max(1, s.ms)} 1 0` }}>
              <Named>{stageGroupLabel(s.group)}</Named>
              <span className="block text-[18px] font-semibold text-gray-100 tabular-nums">{s.skip ? "skip" : formatTime(s.ms / 1000)}</span>
              {goal && <span className="block tabular-nums">goal {(goal / 1000).toFixed(1)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
