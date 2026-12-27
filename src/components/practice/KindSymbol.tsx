/**
 * What kind of exercise it is, as a picture: the same one on the plan, between
 * two exercises and beside the count while it is practised. The cube is seen
 * from the front, as it stands while solving, and what the exercise is about
 * is lit in the colour that stage has in every solve line:
 *
 *   cross       the cross, from above
 *   pairs       a corner and its edge, in their slot
 *   last layer  the top layer
 *   solve       all three: cross, pairs, last layer
 *   algorithm   the way of the turns over the last layer
 *   turning     the bars of an even rhythm, in no stage's colour
 *
 * It never stands for a name: the word is always beside it.
 */

import { Timer, TimerOff } from "lucide-react";
import type { ExerciseKind } from "../../logic/coach/names";
import { stageGroupShades } from "../stageGroups";

const [CROSS, F2L, LL] = ["Cross", "F2L", "PLL"].map((s) => stageGroupShades(s)[1]);
const DIM = "color-mix(in srgb, currentColor 22%, transparent)";
/** The nine cells, from the top left; null: not what it is about. */
const CELLS: Record<Exclude<ExerciseKind, "turning">, (string | null)[]> = {
  cross: [null, CROSS, null, CROSS, CROSS, CROSS, null, CROSS, null],
  pairs: [null, null, null, null, null, F2L, null, null, F2L],
  "last-layer": [LL, LL, LL, null, null, null, null, null, null],
  algorithm: [LL, LL, LL, null, null, null, null, null, null],
  solve: [LL, LL, LL, F2L, F2L, F2L, CROSS, CROSS, CROSS],
};

/** `clock`: these solves are timed, or slow on purpose and without a clock. */
export function KindSymbol({ kind, size = 24, clock, className = "" }: { kind: ExerciseKind; size?: number; clock?: "timed" | "slow"; className?: string }) {
  const clocked = !!clock && size >= 40;
  const Clock = clock === "slow" ? TimerOff : Timer;
  return (
    <span className={`relative inline-block shrink-0 text-gray-300 ${className}`} style={{ width: size, height: size }} aria-hidden data-kind={kind}>
      <svg viewBox="0 0 30 30" className="size-full">
        {kind === "turning"
          ? [0, 1, 2, 3].map((i) => <rect key={i} x={0.5 + i * 7.6} y={7} width={6.2} height={16} rx={1.4} fill="currentColor" />)
          : CELLS[kind].map((c, i) => !(clocked && i === 8) && <rect key={i} x={(i % 3) * 10 + 0.7} y={Math.floor(i / 3) * 10 + 0.7} width={8.6} height={8.6} rx={1.8} fill={c ?? DIM} />)}
        {kind === "algorithm" && <path d="M25 25.5V15.5H6M10.5 11 6 15.5l4.5 4.5" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
      {/* in the place of the last cell */}
      {clocked && <Clock size={size * 0.38} strokeWidth={2.4} className="absolute -right-[4%] -bottom-[4%] text-white" />}
    </span>
  );
}
