/** The kinds of crosses that can cost somebody moves again and again (habits.ts), read from the case alone. */

import { type CrossState, EDGES, bottomOffset } from "../crossCoach/crossModel";
import { needsIdea } from "./ideaDrill";

export type SituationId = "flipped-bottom" | "flipped-top" | "swapped" | "along" | "bottom-turn";

const place = (s: CrossState, e: number) => s[e] >> 1;
const flipped = (s: CrossState, e: number) => s[e] % 2 === 1;

// Swapped: two beside each other. Opposite ones that changed places also match each other, and a half turn of the bottom takes both home.
export const IS: Record<SituationId, (s: CrossState) => boolean> = {
  "flipped-bottom": (s) => EDGES.some((e) => place(s, e) >= 4 && place(s, e) <= 7 && flipped(s, e)),
  "flipped-top": (s) => EDGES.some((e) => place(s, e) <= 3 && flipped(s, e)),
  swapped: (s) => EDGES.some((a) => EDGES.some((b) => a < b && b !== a + 2 && bottomOffset(s, a) !== null && bottomOffset(s, b) !== null && place(s, a) === 4 + b && place(s, b) === 4 + a)),
  // Every shortest way has it: one turn that does two jobs; a turn of the bottom before the end (one as the last turn everybody knows).
  along: (s) => needsIdea(s, "along"),
  "bottom-turn": (s) => needsIdea(s, "bottom"),
};

export const situationsOf = (s: CrossState): SituationId[] => (Object.keys(IS) as SituationId[]).filter((id) => IS[id](s));
