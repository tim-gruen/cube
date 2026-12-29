/** Whether the Solve page is on solves for the cross, and how long the crosses are (services/crossSolves). */

import { useSyncExternalStore } from "react";
import { type CrossSolves, crossSolves, onCrossSolves } from "../services/crossSolves";

export const useCrossSolves = (): CrossSolves => useSyncExternalStore(onCrossSolves, crossSolves);
