/**
 * The solve replay's view preferences, kept in this browser; every user of a
 * hook follows a change at once:
 *
 * - step focus (stepFocus.ts) on / off — on by default (`nact_replay_focus`);
 * - gyro (`nact_replay_gyro`) — the replay cube turned as the solver held it,
 *   from the solve's recorded orientation track — off by default.
 */

import { useCallback, useEffect, useState } from "react";

function usePreference(key: string, event: string, fallback: boolean): [boolean, () => void] {
  const read = useCallback(() => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v === "true";
    } catch {
      return fallback;
    }
  }, [key, fallback]);
  const [on, setOn] = useState(read);
  useEffect(() => {
    const sync = () => setOn(read());
    window.addEventListener(event, sync);
    return () => window.removeEventListener(event, sync);
  }, [event, read]);
  const toggle = useCallback(() => {
    try {
      localStorage.setItem(key, String(!read()));
    } catch {
      // not kept
    }
    window.dispatchEvent(new Event(event));
  }, [key, event, read]);
  return [on, toggle];
}

export const useReplayFocus = (): [boolean, () => void] => usePreference("nact_replay_focus", "nact-replay-focus", true);

export const useReplayGyro = (): [boolean, () => void] => usePreference("nact_replay_gyro", "nact-replay-gyro", false);
