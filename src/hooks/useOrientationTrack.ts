/**
 * Records a solve's orientation track (logic/orientationTrack) while it is
 * timed: the session's calibrated gyro orientation, from the timer start,
 * downsampled by a TrackSampler — a plain object in a ref, never React
 * state (the gyro reports many times a second; nothing re-renders).
 *
 * Times are the page clock at the reading's arrival minus the timer start
 * (record.moves' relativeMs are the moves' own times on the same clock), so
 * a reading lags what it shows by the Bluetooth latency.
 *
 * The recording stops when `recording` goes false (the solve is done) but
 * stays in the ref for the completion effect to take (`take`), which also
 * checks it is this solve's (the same timer start).
 */

import { useCallback, useEffect, useRef } from "react";
import type { SmartCubeSession } from "@wodzik/cubecore/bluetooth";
import { TrackSampler, type TrackSample } from "../logic/orientationTrack";

export function useOrientationTrack(
  session: SmartCubeSession | null,
  recording: boolean,
  startTime: number | null
): (startTime: number, endMs: number) => TrackSample[] | null {
  const ref = useRef<{ sampler: TrackSampler; startTime: number } | null>(null);

  useEffect(() => {
    if (!recording || !session || startTime === null) return;
    const sampler = new TrackSampler();
    ref.current = { sampler, startTime };
    // How it is held as the timer starts (after the start's alignToGrip), then each reading.
    const now = session.orientation;
    if (now) sampler.push(Math.max(0, performance.now() - startTime), now);
    return session.on("orientation", (q) => sampler.push(performance.now() - startTime, q));
  }, [recording, session, startTime]);

  /** The track of the solve timed from `start`, up to `endMs` after it — once (null: none recorded). */
  return useCallback((start: number, endMs: number) => {
    const rec = ref.current;
    if (!rec || rec.startTime !== start) return null;
    ref.current = null;
    const samples = rec.sampler.until(endMs);
    return samples.length > 0 ? samples : null;
  }, []);
}
