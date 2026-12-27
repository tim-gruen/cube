/** The two crosses with an idea in them (ideaDrill.ts): which they are and what they are called. Apart, as the list of trainers needs only this. */

import type { TrainerType } from "../../types/trainer";

export type DrillIdea = "along" | "bottom";
/** Named: the edge it is about; told: that there is such a turn; none: nothing. */
export type DrillHelp = "named" | "told" | "none";

export const DRILL_OF: Partial<Record<TrainerType, DrillIdea>> = { "cross-along": "along", "cross-bottom": "bottom" };
export const DRILL_TYPE = { along: "cross-along", bottom: "cross-bottom" } as const satisfies Record<DrillIdea, TrainerType>;
export const isDrill = (type: TrainerType): boolean => DRILL_OF[type] !== undefined;

export const DRILL_TEXT: Record<DrillIdea, { label: string; rule: string }> = {
  along: { label: "One in, one along", rule: "Let the turn that puts one edge in bring a wrong one to the middle." },
  bottom: { label: "Turn the bottom first", rule: "An edge is one turn from the bottom but over the wrong place: turn the bottom under it first." },
};
