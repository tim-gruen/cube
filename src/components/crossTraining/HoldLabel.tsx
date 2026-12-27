/**
 * How to hold the cube right now: a small drawing of its top and front face,
 * and the same in words. The frame it gets is the one the scramble is lettered
 * for and the cube is drawn in (logic/crossTraining/grip).
 *
 * With a gyroscope the cube says itself how it is held. Only the top colour is
 * compared: which way the front points drifts over minutes, and a wrong
 * warning would be worse than none.
 */

import { useEffect, useState } from "react";
import type { Face, Frame } from "@wodzik/cubecore/core";
import { readGrip } from "@wodzik/cubecore/bluetooth";
import { useSmartCubeConnection } from "../../hooks/useSmartCube";
import { useGyro } from "../../hooks/useGyro";
import { holdOf, holdText } from "../../logic/crossTraining/grip";
import { QUIET } from "./ui";

/** Held like that for this long before anything is said: turning the cube passes through other grips. */
const SETTLED_MS = 700;

/** The colour on top by the gyroscope, once settled; null when it can't say. */
function useHeldTop(): Face | null {
  const session = useSmartCubeConnection()?.session ?? null;
  const { gyro, supported } = useGyro();
  const [top, setTop] = useState<Face | null>(null);
  useEffect(() => {
    setTop(null);
    if (!session || !gyro || !supported) return;
    let candidate: { top: Face; since: number } | null = null;
    return session.on("orientation", (q) => {
      const { grip, offDeg } = readGrip(q);
      const now = performance.now();
      if (offDeg > 35) candidate = null;
      else if (candidate?.top !== grip.face.U) candidate = { top: grip.face.U, since: now };
      else if (now - candidate.since >= SETTLED_MS) setTop(grip.face.U);
    });
  }, [session, gyro, supported]);
  return top;
}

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

/** `title`: whose scramble it is, while the last result still stands below it. `turn`: the cube has to be turned over to get here. `known`: it was said before, so only what has to change is said (its room stays). */
export function HoldLabel({ frame, title, turn = false, known = false }: { frame: Frame; title?: string; turn?: boolean; known?: boolean }) {
  const held = useHeldTop();
  const { resetGyro } = useGyro();
  const wrong = held !== null && held !== frame.face.U;
  const now = wrong || (turn && held === null);
  const text = holdText(frame);
  if (known && !now) return <div className="flex min-h-11 items-center text-[18px] text-gray-300">{title && <p data-testid="hold">{title}</p>}</div>;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-h-11" data-testid="hold" data-now="hold">
      <HoldPicture frame={frame} />
      <p className={now ? "text-[22px] font-semibold text-white" : "text-[18px] text-gray-300"}>{title || now ? `${title ?? "Turn the cube"}: ${text.toLowerCase()}` : text}</p>
      {wrong && (
        <button className={QUIET} onClick={resetGyro} title="Hold the cube as drawn here, then press: the gyroscope starts from there">
          I hold it like that
        </button>
      )}
    </div>
  );
}
