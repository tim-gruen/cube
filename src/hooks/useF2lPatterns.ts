/** The F2L patterns (services/f2lPatterns) while a component shows them; `on` false: nothing is read. */

import { useEffect, useSyncExternalStore } from "react";
import { type F2lPatternsSnapshot, f2lPatternsSnapshot, onF2lPatterns, openF2lPatterns } from "../services/f2lPatterns";

export function useF2lPatterns(on = true): F2lPatternsSnapshot {
  useEffect(() => (on ? openF2lPatterns() : undefined), [on]);
  return useSyncExternalStore(onF2lPatterns, f2lPatternsSnapshot);
}
