/** The user's own algorithms (services/myAlgs) while a component shows them. */

import { useEffect, useSyncExternalStore } from "react";
import { type MyAlgsSnapshot, myAlgsSnapshot, onMyAlgs, openMyAlgs } from "../services/myAlgs";

export function useMyAlgs(): MyAlgsSnapshot {
  useEffect(openMyAlgs, []);
  return useSyncExternalStore(onMyAlgs, myAlgsSnapshot);
}
