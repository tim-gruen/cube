/**
 * Lost in the middle of an F2L, and asked for with the cube itself. First only
 * where the next pair is: finding it is what is being practised. Asked once
 * more: the way for it, one turn at a time, from exactly where the cube is; a
 * wrong turn turns into the one that takes it back. The next pair in, it is
 * gone again.
 *
 * The cube on the screen is the cube in the hand, held as it is (gyroscope)
 * or as the page asks for.
 */

import { useEffect, useMemo, useRef } from "react";
import type { Frame, State } from "@wodzik/cubecore/core";
import { followHand, type WayOut as Way } from "../../logic/lookahead/wayOut";
import type { PairSlot } from "../../logic/lookahead/turns";
import { heldSlot, heldTokens } from "../../logic/f2lPatterns/held";
import { helpTitle, helpWhere } from "../../logic/lookahead/words";
import { focusMask } from "../../logic/stepFocus";
import { CubeVisualisation, type CubeVisualisationRef } from "../CubeVisualisation";
import { HELD_CAMERA } from "../player/StepPlayer";
import { Named } from "../practice/Named";

export interface Help {
  way: Way;
  /** The pairs that are in. */
  had: PairSlot[];
  /** The way itself is asked for, not only where the pair is. */
  shown: boolean;
}

export function WayOut({ help, tokens, state, frame, held, grip }: { help: Help; tokens: readonly string[]; state: State; frame: Frame; held: Frame; grip: Frame | null }) {
  const picture = useRef<CubeVisualisationRef>(null);
  const { way, had, shown } = help;
  useEffect(() => picture.current?.setState(state), [state]);
  const mask = useMemo(() => focusMask("pair", frame, way.slot, had), [frame, way.slot, had]);
  const begun = useRef({ way, from: held });
  if (begun.current.way !== way) begun.current = { way, from: held };
  const { hand, from } = followHand(way, tokens, frame, begun.current.from, grip);
  begun.current.from = from;
  const letters = hand?.tokens ?? heldTokens(tokens, frame, held);
  const name = (s: PairSlot) => heldSlot(s, frame, held);
  return (
    <section className="grid items-center gap-x-10 gap-y-4 sm:grid-cols-[min(56svh,30rem)_minmax(0,1fr)]" data-testid="way-out" data-shown={shown}>
      <div className="h-[38vh] sm:h-[min(56svh,30rem)]">
        <CubeVisualisation ref={picture} orientation={hand?.held ?? held} mask={mask} backView="top-right" cameraLatitude={HELD_CAMERA.latitude} cameraLongitude={HELD_CAMERA.longitude} />
      </div>
      <div className="flex min-w-0 flex-col gap-4" aria-live="polite">
        <p className="text-[28px] font-semibold leading-tight text-white"><Named>{helpTitle(way.slot, frame)}</Named></p>
        {shown ? (
          <>
            <p data-turn className="text-[112px] font-bold leading-none tracking-tight sm:text-[160px]" style={{ color: "var(--move-current)" }}>
              {letters[0]}
            </p>
            <p className="min-h-8 text-[22px] leading-snug text-gray-400">{letters.slice(1).join(" ")}</p>
          </>
        ) : (
          <>
            <p className="max-w-prose text-[22px] leading-snug text-gray-200"><Named>{helpWhere(way, name)}</Named></p>
            <p className="max-w-prose text-[22px] leading-snug text-gray-400">Find it on your cube.</p>
          </>
        )}
      </div>
    </section>
  );
}
