/**
 * The cube has to be held another way from here on: over the whole page, before
 * the first turn, with the cube being turned from the old hold to the new one.
 * With a gyroscope it goes by itself as soon as the cube is held so. Without,
 * or where the gyroscope is wrong, four turns of any side say so: the gesture
 * of every other moment between two exercises.
 *
 * It takes the cube over meanwhile (useSmartCube captureMoves), so no turn made
 * in the wrong hold counts for anything.
 */

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import type { Frame } from "@wodzik/cubecore/core";
import { useSmartCubeConnection } from "../../hooks/useSmartCube";
import { isRound, keepRest, roundTurn } from "../../logic/coach/roundTurn";
import { holdOf } from "../../logic/crossTraining/grip";
import { SECONDARY } from "../crossTraining/ui";
import { TurnRound } from "./FourTimes";
import { HoldCube } from "./HoldCube";
import { Quarters } from "./Quarters";
import { useHeld } from "./useHeld";

/** Time to see that it is right. */
const RIGHT_MS = 700;

export function HoldChange({ frame, from, onDone }: { frame: Frame; from: Frame; onDone: () => void }) {
  const capture = useSmartCubeConnection()?.captureMoves;
  const { held, holdsLikeThat } = useHeld();
  const [turned, setTurned] = useState(0);
  const [said, setSaid] = useState(false);
  const over = from.face.U !== frame.face.U;
  // a front that has changed is compared too; the top alone where only that was wrong
  const right = said || (held !== null && (over ? held.face.U === frame.face.U : held.id === frame.id));
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!right) return;
    const id = setTimeout(() => done.current(), RIGHT_MS);
    return () => clearTimeout(id);
  }, [right]);

  const like = () => {
    holdsLikeThat(frame);
    setSaid(true);
  };
  const likeRef = useRef(like);
  likeRef.current = like;
  useEffect(() => {
    if (!capture) return;
    const round = roundTurn(performance.now());
    const release = capture((move, t) => {
      const x = round.push(move, t);
      setTurned(x.done);
      if (!isRound(x)) return;
      keepRest(move, capture);
      setTimeout(() => likeRef.current(), 0);
    });
    return () => void release();
  }, [capture]);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    button.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  const onKey = (e: KeyboardEvent) => {
    e.nativeEvent.stopPropagation();
    if (e.key === "Escape") like();
  };

  const { top, front } = holdOf(frame);
  const line = (colour: string, words: string) => (
    <p className="flex items-center gap-4">
      <span className="size-[0.8em] shrink-0 rounded-[0.14em] ring-1 ring-black/40" style={{ background: colour }} />
      {words}
    </p>
  );
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Hold the cube another way" data-dialog data-testid="hold-change" data-right={right} onKeyDown={onKey} className="app-bg fixed inset-0 z-[95] flex overflow-y-auto">
      <div data-now="hold" className="m-auto flex flex-col items-center gap-x-16 gap-y-6 px-6 py-8 sm:flex-row">
        <HoldCube frame={frame} from={right ? null : from} size={300} />
        <div className="flex min-w-0 flex-col gap-6">
          <h2 className="flex min-h-9 items-center gap-3 text-[28px] font-semibold leading-tight text-gray-300" role="status">
            {right ? (
              <>
                <Check size={34} strokeWidth={3} className="text-emerald-400" aria-hidden /> <span className="text-white">Right</span>
              </>
            ) : over ? (
              "Turn the cube over"
            ) : (
              "Turn the cube"
            )}
          </h2>
          <div className="flex flex-col gap-2 text-[34px] font-semibold leading-tight text-white sm:text-[48px]">
            {line(top.colour, `${top.name} on top`)}
            {line(front.colour, `${front.name} in front`)}
          </div>
          <div className={`mt-2 flex flex-col items-start gap-2 ${right ? "invisible" : ""}`}>
            <button ref={button} onClick={like} className={`${SECONDARY} h-12! px-6!`}>
              I hold it like that
            </button>
            {capture && (
              <p className="flex min-h-7 items-center gap-3 text-[18px] text-gray-300">
                <span>
                  <TurnRound side={null} size={26} />
                  Or turn any side four times.
                </span>
                {turned > 0 && <Quarters done={turned} />}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
