/**
 * The cube from above, as held: each corner of it is a slot, filled as high as
 * its share of pairs that went in without a stop and without turns for
 * nothing. Solid is what held, empty is what broke, as on a SolveLine.
 */

import { SLOT_WORDS } from "../../logic/f2lPatterns/held";
import type { SlotCount } from "../../logic/f2lPatterns/patterns";
import type { PairSlot } from "../../logic/lookahead/turns";
import { stageGroupShades } from "../stageGroups";

const CELL = 72;
const GAP = 4;
const at = (i: number) => i * (CELL + GAP);
const CORNER: Record<PairSlot, [col: number, row: number]> = { BL: [0, 0], BR: [2, 0], FL: [0, 2], FR: [2, 2] };
const SIZE = at(3) - GAP;

export function SlotPicture({ slots }: { slots: readonly SlotCount[] }) {
  const of = new Map(slots.map((s) => [s.slot, s]));
  const colour = stageGroupShades("F2L")[0];
  const label = (slot: PairSlot) => {
    const s = of.get(slot)!;
    const right = slot[1] === "R";
    return (
      <div className={`flex flex-col justify-center ${right ? "" : "items-end text-right"}`}>
        <span className="text-[15px] text-gray-300 first-letter:uppercase">{SLOT_WORDS[slot]}</span>
        <span className="text-[22px] font-semibold tabular-nums leading-tight text-gray-100">{s.n ? `${s.n - s.broke} of ${s.n}` : "None yet"}</span>
      </div>
    );
  };
  return (
    <div className="grid w-full max-w-md grid-cols-[auto_1fr_auto] gap-x-4 whitespace-nowrap sm:gap-x-6">
      <div className="grid grid-rows-3">
        {label("BL")}
        <span />
        {label("FL")}
      </div>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="w-full" role="img" aria-label={slots.map((s) => `${SLOT_WORDS[s.slot]}: held ${s.n - s.broke} of ${s.n}`).join(", ")}>
        {[0, 1, 2].flatMap((row) =>
          [0, 1, 2].map((col) => {
            const slot = (Object.keys(CORNER) as PairSlot[]).find((s) => CORNER[s][0] === col && CORNER[s][1] === row);
            const c = slot && of.get(slot)!;
            const h = c?.n ? (CELL * (c.n - c.broke)) / c.n : 0;
            return (
              <g key={`${col}${row}`}>
                <rect x={at(col)} y={at(row)} width={CELL} height={CELL} rx={8} fill={slot ? "var(--color-gray-800)" : "none"} stroke="var(--color-gray-700)" strokeWidth={slot ? 0 : 1.5} />
                {h > 0 && <path d={bar(at(col), at(row) + CELL - h, CELL, h)} fill={colour} />}
              </g>
            );
          })
        )}
      </svg>
      <div className="grid grid-rows-3">
        {label("BR")}
        <span />
        {label("FR")}
      </div>
      <span />
      <span className="pt-2 text-center text-[15px] text-gray-400">Front</span>
    </div>
  );
}
/** Round at the bottom; at the top only when it fills the slot. */
function bar(x: number, y: number, w: number, h: number): string {
  const r = Math.min(8, h);
  const t = h > w - 4 ? r : 0;
  return `M${x + t},${y} H${x + w - t} Q${x + w},${y} ${x + w},${y + t} V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} H${x + r} Q${x},${y + h} ${x},${y + h - r} V${y + t} Q${x},${y} ${x + t},${y} Z`;
}
