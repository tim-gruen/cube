/**
 * Following a piece through the cross (logic/crossTraining/follow): which one
 * before the first turn (one line, that moment is for looking), and the question after the last. The colours are the
 * names, so both hold in any grip.
 */

import type { Frame } from "@wodzik/cubecore/core";
import { type FollowChoice, colourOf, pieceText } from "../../logic/crossTraining/follow";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import { Named } from "../practice/Named";

/** Its stickers, side by side. */
function Piece({ frame, sides }: { frame: Frame; sides: string }) {
  return (
    <span className="inline-flex gap-0.5 rounded bg-black p-1" aria-hidden>
      {[...sides].map((s) => (
        <span key={s} className="size-6 rounded-sm" style={{ background: BOTTOM_COLOURS.find(([f]) => f === frame.face[s as "F"])![2] }} />
      ))}
    </span>
  );
}

interface Props {
  frame: Frame;
  follow: FollowChoice;
  /** The corner and its edge. */
  both: boolean;
}

export function FollowPlan({ frame, follow: { slot }, both }: Props) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-3 max-w-[30ch] text-[28px] font-semibold leading-tight text-white" data-testid="follow">
      <span className="flex gap-2">
        <Piece frame={frame} sides={`D${slot}`} />
        {both && <Piece frame={frame} sides={slot} />}
      </span>
      First the cross, then follow {pieceText(frame, slot, "corner")}
      {both && " and its edge"}.
    </p>
  );
}

/** While the cross is turned, then the question. The room for it stays the same, so nothing jumps. */
export function FollowQuestion({ frame, follow, asking }: Props & { asking: boolean }) {
  const { slot, asked } = follow;
  if (!asking)
    return (
      <p className="min-h-[10.5rem] text-[28px] font-semibold leading-tight text-gray-300" data-testid="follow-turning" data-now="piece">
        Turn the cross.
      </p>
    );
  const [a, b] = [colourOf(frame, slot[0]), colourOf(frame, slot[1])];
  return (
    <div className="min-h-[10.5rem]" role="status" data-testid="follow-question" data-now="piece">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[28px] font-semibold leading-tight text-white">
        <Piece frame={frame} sides={asked === "corner" ? `D${slot}` : slot} />
        Where is {pieceText(frame, slot, asked)}?
      </p>
      <p className="mt-4 max-w-[44ch] text-[18px] sm:text-[22px] text-gray-200">
        <Named>{`Without looking: turn the top until it is ${asked === "corner" ? `between ${a} and ${b}` : `on the ${a} side`}. Then turn any side.`}</Named>
      </p>
      <p className="mt-2 text-[18px] sm:text-[22px] text-gray-200">Not on top? Turn the bottom.</p>
    </div>
  );
}
