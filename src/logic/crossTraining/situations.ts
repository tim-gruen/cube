/** The kinds of crosses that can cost somebody moves again and again (habits.ts), read from the case alone. */

import { type CrossState, D, EDGES, bottomOffset, crossKey, faceOf, turn } from "../crossCoach/crossModel";
import { crossTable } from "./shortScramble";

export type SituationId = "flipped-bottom" | "flipped-top" | "swapped" | "bottom-turn";

/** Whether every shortest way turns the bottom. */
function needsBottomTurn(s: CrossState): boolean {
  const { distance } = crossTable();
  // Shortest ways without one: follow only turns of the other faces that come closer.
  const without = (at: CrossState): boolean => {
    const left = distance[crossKey(at)];
    if (!left) return true;
    for (let m = 0; m < 18; m++) {
      if (faceOf(m) === D) continue;
      const next = turn(at, m);
      if (distance[crossKey(next)] < left && without(next)) return true;
    }
    return false;
  };
  return !without(s);
}

const place = (s: CrossState, e: number) => s[e] >> 1;
const flipped = (s: CrossState, e: number) => s[e] % 2 === 1;

// Swapped: two beside each other. Opposite ones that changed places also match each other, and a half turn of the bottom takes both home.
export const IS: Record<SituationId, (s: CrossState) => boolean> = {
  "flipped-bottom": (s) => EDGES.some((e) => place(s, e) >= 4 && place(s, e) <= 7 && flipped(s, e)),
  "flipped-top": (s) => EDGES.some((e) => place(s, e) <= 3 && flipped(s, e)),
  swapped: (s) => EDGES.some((a) => EDGES.some((b) => a < b && b !== a + 2 && bottomOffset(s, a) !== null && bottomOffset(s, b) !== null && place(s, a) === 4 + b && place(s, b) === 4 + a)),
  "bottom-turn": needsBottomTurn,
};

export const situationsOf = (s: CrossState): SituationId[] => (Object.keys(IS) as SituationId[]).filter((id) => IS[id](s));
