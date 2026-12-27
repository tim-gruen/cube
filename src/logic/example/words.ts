/** Which solve is meant, the same everywhere. */

import { formatTimeMs } from "../statistics";

export const day = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
export const solveTitle = (at: number, timeMs: number) => `Your solve of ${day(at)}, ${formatTimeMs(timeMs)}`;
