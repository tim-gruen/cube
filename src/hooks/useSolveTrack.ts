/**
 * A solve's orientation track for the replay's gyro view: read from
 * IndexedDB in the background (services/solveTracks), decoded once. Null
 * until it is there, and for a solve without one.
 */

import { useEffect, useState } from "react";
import type { SolveRecord } from "../types/solve";
import type { TrackSample } from "../logic/orientationTrack";
import { loadSolveTracks, trackOf } from "../services/solveTracks";

export function useSolveTrack(record: Pick<SolveRecord, "id" | "hasOrientationTrack">): TrackSample[] | null {
  const { id, hasOrientationTrack } = record;
  const [track, setTrack] = useState<TrackSample[] | null>(() => (hasOrientationTrack ? (trackOf(id) ?? null) : null));
  useEffect(() => {
    if (!hasOrientationTrack) {
      setTrack(null);
      return;
    }
    let live = true;
    setTrack(trackOf(id) ?? null);
    void loadSolveTracks().then(() => {
      if (live) setTrack(trackOf(id) ?? null);
    });
    return () => {
      live = false;
    };
  }, [id, hasOrientationTrack]);
  return track;
}
