/**
 * The gesture for "go on", as a picture: a side of the cube, in its colour,
 * turned all the way round. The sentence beside it says only which side and
 * how often. `side`: "bottom" and the like without a colour, null: any other.
 */

import type { Face } from "@wodzik/cubecore/core";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";

const colourOf = (side: Face | string | null) => BOTTOM_COLOURS.find(([face, name]) => side !== null && (face === side || name.toLowerCase() === side.toLowerCase()))?.[2];

export function TurnRound({ side, size = 24 }: { side: Face | string | null; size?: number }) {
  const colour = colourOf(side);
  return (
    <svg aria-hidden viewBox="0 0 26 26" className="-my-2 mr-[0.45em] inline-block align-middle" style={{ width: size, height: size }} data-turn-round={side ?? "other"}>
      <rect x={8} y={8} width={10} height={10} rx={2} fill={colour ?? "none"} stroke={colour ? "rgb(0 0 0 / 0.45)" : "currentColor"} strokeWidth={colour ? 1 : 1.6} />
      {/* three quarters and more, clockwise, with its head where it began */}
      <path d="M21.6 7.2A10.4 10.4 0 1 0 23.4 13" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
      <path d="M22.6 2.6 22 7.8 16.9 7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
