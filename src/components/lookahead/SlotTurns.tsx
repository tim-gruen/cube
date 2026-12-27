/** How each slot is lifted and put back, where it is on the cube from above: which pair comes next is shown like that. */

import { SLOT_AT } from "../../logic/practice/lookAt";
import { stageGroupShades } from "../stageGroups";

const TURNS = { BL: "L L'", BR: "R' R", FL: "L' L", FR: "R R'" } as const;

export function SlotTurns() {
  const [, light] = stageGroupShades("F2L");
  return (
    <div role="img" aria-label="Back left L L', back right R' R, front left L' L, front right R R'" className="grid w-fit grid-cols-3 gap-1 text-[18px] font-bold" data-testid="slot-turns">
      {Array.from({ length: 9 }, (_, i) => {
        const slot = (Object.keys(SLOT_AT) as (keyof typeof SLOT_AT)[]).find((s) => (s[1] === "L" ? 0 : 2) === i % 3 && (s[0] === "B" ? 0 : 2) === Math.floor(i / 3));
        return (
          <span key={i} className={`grid h-11 w-16 place-items-center rounded-md ${slot ? "text-[#16181b]" : "bg-white/[0.07] text-[15px] font-normal text-gray-400"}`} style={slot && { background: light }}>
            {slot ? TURNS[slot] : i === 7 && "Front"}
          </span>
        );
      })}
    </div>
  );
}
