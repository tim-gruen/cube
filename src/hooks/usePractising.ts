/** Whether the page on show stands for a block of the coach (services/practising). */

import { useSyncExternalStore } from "react";
import { onPractising, opened, practising } from "../services/practising";

export const usePractising = (): boolean => useSyncExternalStore(onPractising, practising);
export const useOpened = (): string | null => useSyncExternalStore(onPractising, opened);
