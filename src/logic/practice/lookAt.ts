/**
 * Where a cue says to look, as places on the cube seen from above with the
 * front at the bottom: five by five, the top in the middle, around it the
 * upper stickers of the sides, and at the corners the four slots below.
 *
 *    0  1  2  3  4      slot BL, back,  slot BR
 *    5  6  7  8  9
 *   10 11 12 13 14      left,    top,   right
 *   15 16 17 18 19
 *   20 21 22 23 24      slot FL, front, slot FR
 *
 * Only for cues that name a place: a cue about when or how has none.
 *
 * Pure.
 */

import type { PracticeRef } from "./howTo";
import type { StageName } from "./named";

export interface LookAt {
  stage: StageName;
  /** One after the other. */
  steps: number[][];
}

export const SLOT_AT = { BL: 0, BR: 4, FL: 20, FR: 24 } as const;
const TOP = [6, 7, 8, 11, 12, 13, 16, 17, 18];
const EDGES = [7, 11, 13, 17];
const CORNERS = [6, 8, 16, 18];
const FRONT_CORNERS = [21, 23];
const RIGHT_CORNERS = [9, 19];

export function lookAt(r: PracticeRef): LookAt | null {
  // the smaller exercise has a cue of its own
  if (r.easier) return null;
  switch (r.id) {
    case "oll-before":
      return { stage: "OLL", steps: [EDGES] };
    case "oll-see":
      return r.name ? null : { stage: "OLL", steps: [EDGES, CORNERS] };
    case "pll-before":
      return { stage: "PLL", steps: [FRONT_CORNERS] };
    case "pll-see":
      return r.name ? null : { stage: "PLL", steps: [FRONT_CORNERS, RIGHT_CORNERS] };
    case "hidden-piece":
      return { stage: "F2L", steps: [TOP, [SLOT_AT.FL, SLOT_AT.FR], [SLOT_AT.BL]] };
    case "slot-unseen":
      // one slot alone: its corner is anywhere
      return r.slots?.length === 1 ? null : { stage: "F2L", steps: [TOP, [SLOT_AT.FL, SLOT_AT.FR], [SLOT_AT.BL, SLOT_AT.BR]] };
    case "after-back":
      return { stage: "F2L", steps: [[11, 12, 13, 16, 17, 18]] };
    default:
      return null;
  }
}
