/**
 * A solve's orientation track for the replay's gyro view: read from
 * IndexedDB in the background (services/solveTracks), decoded once. Null
 * until it is there, and for a solve without one.
 */

import { useEffect, useState } from "react";
import type { SolveRecord } from "../types/solve";
import type { TrackSample } from "../logic/orientationTrack";
import { heldSolve, loadSolveTracks, trackOf } from "../services/solveTracks";

/** The track as the cube was held (`heldSolve` puts it right). */
const heldTrack = (record: SolveRecord) => (heldSolve(record), trackOf(record.id));

export function useSolveTrack(record: SolveRecord): TrackSample[] | null {
  const { id, hasOrientationTrack } = record;
  const [track, setTrack] = useState<TrackSample[] | null>(() => (hasOrientationTrack ? (heldTrack(record) ?? null) : null));
  useEffect(() => {
    if (!hasOrientationTrack) {
      setTrack(null);
      return;
    }
    let live = true;
    setTrack(heldTrack(record) ?? null);
    void loadSolveTracks().then(() => {
      if (live) setTrack(heldTrack(record) ?? null);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, hasOrientationTrack]);
  return track;
}
