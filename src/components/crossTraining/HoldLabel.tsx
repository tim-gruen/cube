/**
 * How to hold the cube right now: a small drawing of its top and front face,
 * and the same in words. The frame it gets is the one the scramble is lettered
 * for and the cube is drawn in (logic/crossTraining/grip).
 *
 * It is on every page that asks for a hold, so it is also what knows when the
 * hold changes for the hands (services/holdAsked), whatever page asked before.
 * A change stops everything until the cube is turned (practice/HoldChange):
 * nobody reads a line in small when the last twenty scrambles were held the
 * same way. The same when the cube itself says, before the first turn of an
 * exercise, that it is held with another colour on top.
 *
 * With a gyroscope the cube says itself how it is held. For a warning only the
 * top colour is compared: which way the front points drifts over minutes, and
 * a wrong warning would be worse than none.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Frame } from "@wodzik/cubecore/core";
import { useSmartCubeConnection } from "../../hooks/useSmartCube";
import { holdOf, holdText } from "../../logic/crossTraining/grip";
import { askedHold, holdAsked, holdFollowed } from "../../services/holdAsked";
import { currentBlock } from "../../services/coachPlan";
import { onSessionMoment, sessionMoment } from "../../services/session";
import { HoldChange } from "../practice/HoldChange";
import { HoldCube } from "../practice/HoldCube";
import { useHeld } from "../practice/useHeld";
import { QUIET } from "./ui";

export function HoldPicture({ frame, size = 40 }: { frame: Frame; size?: number }) {
  const { top, front } = holdOf(frame);
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="shrink-0">
      <g stroke="#1a1c1f" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M9 4h22l6 12H3z" fill={top.colour} />
        <path d="M3 16h34v21H3z" fill={front.colour} />
      </g>
    </svg>
  );
}

/** Something else is over the page: what it asks for is not read yet. */
const covered = () => !!sessionMoment() && sessionMoment()!.kind !== "round";

/** `title`: whose scramble it is, while the last result still stands below it. `turn`: the cube has to be turned over to get here, as in every try: said here and not over the page. `known`: it was said before, so it stands there in small (its room stays). `small`: a part of another line, outside a session: only words, and the picture once when the hold is another one than before. */
export function HoldLabel({ frame, title, turn = false, known = false, small = false }: { frame: Frame; title?: string; turn?: boolean; known?: boolean; small?: boolean }) {
  const session = useSmartCubeConnection()?.session ?? null;
  const { held, holdsLikeThat } = useHeld();
  const hidden = useSyncExternalStore(onSessionMoment, covered);
  const wrong = held !== null && held.face.U !== frame.face.U;
  const now = wrong || (turn && held === null);

  const [change, setChange] = useState<{ from: Frame } | null>(() => {
    // during a session always; else a page may only be passed through
    const was = askedHold(!currentBlock());
    return was && was.id !== frame.id && !turn ? { from: was } : null;
  });
  useEffect(() => holdAsked(frame), [frame]);
  // before the first turn only: in the middle of it the cube is looked at from all sides
  const begun = useRef(false);
  useEffect(() => session?.on("move", () => {
    begun.current = true;
    holdFollowed();
  }), [session]);
  const upsideDown = wrong && !known && !turn && !small && !hidden;
  useEffect(() => {
    if (upsideDown && !begun.current && held) setChange((c) => c ?? { from: held });
  }, [upsideDown, held]);

  const words = holdText(frame);
  const over = change && session && !hidden && <HoldChange frame={frame} from={change.from} onDone={() => (holdFollowed(), setChange(null))} />;
  if (small)
    return (
      <span className="flex items-center gap-2" data-testid="hold">
        {over}
        <HoldPicture frame={frame} size={22} />
        <span className="max-sm:sr-only">{words}</span>
      </span>
    );
  if (known && !now)
    return (
      <div className="flex min-h-11 flex-wrap items-center gap-x-5 text-[18px] text-gray-300" data-testid="hold">
        {over}
        {title && <p>{title}</p>}
        <p className="flex items-center gap-2 text-[15px] text-gray-400">
          <HoldPicture frame={frame} size={26} />
          <span className="max-sm:sr-only">{words}</span>
        </p>
      </div>
    );
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1" data-testid="hold" data-now="hold">
      {over}
      {now ? (
        <span className="-my-4 -ml-2">
          <HoldCube frame={frame} from={held ?? undefined} size={76} />
        </span>
      ) : (
        <HoldPicture frame={frame} />
      )}
      <p className={now ? "text-[22px] font-semibold text-white" : "text-[18px] text-gray-300"}>{title || now ? `${now ? "Turn the cube" : title}: ${words[0].toLowerCase()}${words.slice(1)}` : words}</p>
      {wrong && (
        <button className={QUIET} onClick={() => holdsLikeThat(frame)} title="Hold the cube as drawn here, then press: the gyroscope starts from there">
          I hold it like that
        </button>
      )}
    </div>
  );
}
