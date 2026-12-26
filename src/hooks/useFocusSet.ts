/** The focus set in progress, for components (services/focusSet). */

import { useSyncExternalStore } from "react";
import type { FocusSet } from "../logic/focusSet/focusSet";
import { current, subscribe } from "../services/focusSet";

export const useFocusSet = (): FocusSet | null => useSyncExternalStore(subscribe, current, current);
