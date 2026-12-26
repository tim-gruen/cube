/**
 * The trend line of a lever (insights/trends), for the Session focus card.
 * The view this file is named after is the Coach page now.
 */

import type { Lever, LeverId } from "../logic/insights/trends";
import { stageGroupShades } from "./stageGroups";

const GROUP_LABEL: Record<LeverId, string> = {
  cross: "Cross",
  f2l_between: "F2L",
  f2l_inside: "F2L",
  f2l_turn: "F2L",
  rotation: "F2L",
  oll_recog: "OLL",
  oll_exec: "OLL",
  pll_recog: "PLL",
  pll_exec: "PLL",
  auf: "AUF",
  mistakes: "Mistakes",
};
const colourOf = (l: Lever) => stageGroupShades(GROUP_LABEL[l.id])[0];

/** The rolling figure as a line, your usual dashed, your best quarter (or the sub-X target: `target`) dotted. */
export function Sparkline({ lever, height = 44, target = false, className = "" }: { lever: Lever; height?: number; target?: boolean; className?: string }) {
  const refMs = target && lever.targetMs !== null ? lever.targetMs : lever.bestQuarterMs;
  const W = 200;
  const H = height;
  const pad = 3;
  const vals = [...lever.spark, refMs, ...(lever.baseMs === null ? [] : [lever.baseMs])];
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = Math.max(hi - lo, 50);
  const y = (v: number) => pad + (H - 2 * pad) * (1 - (v - lo) / span);
  const n = lever.spark.length;
  const x = (i: number) => (n <= 1 ? W : pad + ((W - 2 * pad) * i) / (n - 1));
  const path = lever.spark.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = lever.spark[n - 1];
  const colour = colourOf(lever);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`w-full block ${className}`} style={{ height: H }} aria-hidden>
      <line x1={0} x2={W} y1={y(refMs)} y2={y(refMs)} stroke="var(--insight-fast)" strokeWidth={1} strokeDasharray="1 3" vectorEffect="non-scaling-stroke" opacity={0.9} />
      {lever.baseMs !== null && (
        <line x1={0} x2={W} y1={y(lever.baseMs)} y2={y(lever.baseMs)} stroke="currentColor" className="text-gray-500" strokeWidth={1} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      )}
      <path d={path} fill="none" stroke={colour} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {n > 0 && <circle cx={x(n - 1) - 1} cy={y(last)} r={2.5} fill={colour} />}
    </svg>
  );
}
