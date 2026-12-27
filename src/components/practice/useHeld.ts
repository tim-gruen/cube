/** How the cube is held, by its gyroscope. */

import { useCallback, useEffect, useState } from "react";
import type { Frame } from "@wodzik/cubecore/core";
import { readGrip } from "@wodzik/cubecore/bluetooth";
import { useGyro } from "../../hooks/useGyro";
import { useSmartCubeConnection } from "../../hooks/useSmartCube";
import { frameQuaternion } from "../../logic/frameView";
import { calibrateAs, isCalibrated } from "../../services/gyroOrientation";

/** Held like that for this long before anything is said: turning the cube passes through other grips. */
const SETTLED_MS = 700;
/** Further off than this from the nearest grip, it is on its way. */
const OFF_DEG = 35;

/** `held`: the grip, once settled; null when nothing can be said: no gyroscope, switched off, or nobody has told it yet how the cube was held. */
export function useHeld(): { held: Frame | null; holdsLikeThat: (frame: Frame) => void } {
  const session = useSmartCubeConnection()?.session ?? null;
  const { gyro, supported } = useGyro();
  const usable = session && gyro && supported ? session : null;
  const [held, setHeld] = useState<Frame | null>(null);
  useEffect(() => {
    setHeld(null);
    if (!usable) return;
    let candidate: { id: number; since: number } | null = null;
    return usable.on("orientation", (q) => {
      if (!isCalibrated(usable)) return;
      const { grip, offDeg } = readGrip(q);
      const now = performance.now();
      if (offDeg > OFF_DEG) candidate = null;
      else if (candidate?.id !== grip.id) candidate = { id: grip.id, since: now };
      else if (now - candidate.since >= SETTLED_MS) setHeld(grip);
    });
  }, [usable]);
  /** Said by the user: the gyroscope starts from there. */
  const holdsLikeThat = useCallback(
    (frame: Frame) => {
      if (!usable) return;
      calibrateAs(usable, frameQuaternion(frame));
      setHeld(frame);
    },
    [usable]
  );
  return { held, holdsLikeThat };
}
