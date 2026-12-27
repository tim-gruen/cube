/** The marked sticker that shows the last turn of a PLL before it starts: for an algorithm, and for the one just done. */

import { useMemo } from "react";
import { type Face, type Frame } from "@wodzik/cubecore/core";
import { type LastTurnName, type Reference, colourSide, references, ruleOf, stickerName, viewBefore, withoutTopTurns } from "../../logic/recognition/lastTurn";
import type { View } from "../../logic/recognition/cues";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import { CueCube } from "./CueCube";
import { Named } from "../practice/Named";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const SIDE: Record<string, Face> = { front: "F", right: "R", back: "B", left: "L" };
const sideText = (side: string) => (side === "front" || side === "back" ? `the ${side}` : `the ${side} side`);
const colourOf = (face: Face) => BOTTOM_COLOURS.find(([f]) => f === face)![1].toLowerCase();
const turnText = (t: LastTurnName) => (t ? t : "no last turn");

/** Of an algorithm as written, held in `frame`: which sticker, and what its colour says. */
export function LastTurnRule({ alg, frame }: { alg: string; frame: Frame }) {
  const seen = useMemo(() => {
    try {
      const turns = withoutTopTurns(alg);
      return { ref: references(turns)[0], view: viewBefore(turns) };
    } catch {
      return null; // an algorithm that cannot be read
    }
  }, [alg]);
  if (!seen) return null;
  return (
    <div className="grid grid-cols-[6rem_1fr] items-start gap-4 sm:grid-cols-[8rem_1fr]" data-testid="last-turn-rule">
      <CueCube kind="pll" view={seen.view} frame={frame} marked={[seen.ref.at]} centres className="w-full" />
      <div className="flex max-w-[44ch] flex-col gap-2 text-[15px] leading-snug text-gray-200">
        <p>
          Bring the PLL into its starting position. {cap(stickerName(seen.ref.at))} shows the last turn: which side has its colour?
        </p>
        <dl className="grid w-fit grid-cols-[auto_auto] gap-x-6 gap-y-0.5">
          {ruleOf(seen.ref).map((r) => (
            <div key={r.side} className="contents">
              <dt className="text-gray-400">{cap(sideText(r.side))}</dt>
              <dd className="font-semibold">{cap(turnText(r.turn))}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** "The middle sticker in front was orange. U' brings it to the right side, where orange is." A sticker that only shifts has a rule of its own. */
export const shownText = (view: View, ref: Reference, turn: LastTurnName, hold: Frame): string => {
  const side = colourSide(view, ref);
  if (!ref.shift) {
    const colour = colourOf(hold.face[SIDE[side]]);
    return `${cap(stickerName(ref.at))} was ${colour}. ${turn ? `${turn} brings it to ${sideText(side)}, where ${colour} is` : `That is the colour of ${sideText(side)}: no last turn`}.`;
  }
  return `${cap(stickerName(ref.at))} was ${colourOf(hold.face[SIDE[side]])}, the colour of ${sideText(side)}. ${turn ? `That means ${turn}` : "That means no last turn"}.`;
};

/** What the PLL just done showed before its first turn. */
export function LastTurnShown({ view, reference, turn, hold }: { view: View; reference: Reference; turn: LastTurnName; hold: Frame }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] items-start gap-5 sm:grid-cols-[11rem_1fr]" data-testid="last-turn-shown">
      <CueCube kind="pll" view={view} frame={hold} marked={[reference.at]} centres className="w-full" />
      <div className="flex max-w-[34ch] flex-col gap-2 text-pretty">
        <p className="text-[15px] text-gray-400">What showed it before you started</p>
        <p className="text-[18px] leading-snug text-gray-100"><Named>{shownText(view, reference, turn, hold)}</Named></p>
      </div>
    </div>
  );
}
