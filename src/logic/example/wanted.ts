/**
 * Which moments show a weakness. Apart from stops.ts because a page asks it
 * before anything is worked out: no kinds, no button.
 *
 * Pure, light.
 */

import type { PairSlot } from "../lookahead/turns";
import type { PracticeRef } from "../practice/howTo";
import type { IdeaKind } from "../crossTraining/ideas";

/**
 * cross-stop: a stop inside the cross · cross: longer than needed · choice: an
 * easier pair passed over · way: a pair in too many turns · wait: a stop before
 * a pair · before-oll: the last pair, with the OLL seen late after it · oll,
 * pll: a long look · last: a wait before the last U turn · own: any part of the
 * solve, as it was turned · good: what went well.
 */
export type StopKind = "cross-stop" | "cross" | "choice" | "way" | "wait" | "before-oll" | "oll" | "pll" | "last" | "own" | "good";

/** What the coach is at: a practice entry (practice/howTo), and the part of the solve (coach/types PartId). */
export interface Weakness {
  how: Pick<PracticeRef, "id" | "pair" | "slots"> | null;
  part: string | null;
}
/** The stops that show it: these kinds, the first one best, and only at this place and in these slots where it is about them. */
export interface Wanted {
  kinds: StopKind[];
  n?: number;
  slots?: readonly PairSlot[];
  /** The kind of cross it is about: its idea is told first. */
  idea?: IdeaKind;
}

const WAITS = /^(f2l-pauses|find-first|two-in-one|late-pair|hidden-piece|after-long|after-back|pace-limit|slot-unseen|case-late|rotations)$/;
const WAYS = /^(f2l-moves|f2l-speed|f2l-grip|case-long|stuck-piece|slot-slow|undo-inside|pair-stop)$/;
const FIRST = /^(first-pair|first-corner|first-edge|short-plan)$/;
const CROSS_KIND = /^cross-(flipped-bottom|flipped-top|swapped|along|bottom-turn)$/;

/** No kinds: there is no moment to look at (an algorithm turned slowly, a slip). */
export function wantedFor({ how, part }: Weakness): Wanted {
  const id = how?.id ?? "";
  const slots = how?.slots?.length ? { slots: how.slots as readonly PairSlot[] } : {};
  if (id === "pair-choice") return { kinds: ["choice"] };
  if (FIRST.test(id)) return { kinds: ["wait"], n: 1 };
  if (id === "second-pair") return { kinds: ["wait"], n: 2 };
  if (id === "late-pair" && how?.pair) return { kinds: ["wait"], n: how.pair };
  if (WAITS.test(id)) return { kinds: ["wait"], ...slots };
  if (WAYS.test(id)) return { kinds: slots.slots ? ["way"] : ["way", "choice"], ...slots };
  if (id === "cross-stops" || id === "plan-longer") return { kinds: ["cross-stop"] };
  if (id === "cross-moves") return { kinds: ["cross"] };
  const kind = CROSS_KIND.exec(id)?.[1];
  if (kind) return { kinds: ["cross"], idea: kind as IdeaKind };
  if (id === "oll-before") return { kinds: ["before-oll"] };
  if (id === "oll-see") return { kinds: ["oll"] };
  if (id === "pll-see") return { kinds: ["pll"] };
  if (id === "auf-last") return { kinds: ["last"] };
  if (id) return { kinds: [] };
  if (part === "oll_recog") return { kinds: ["oll"] };
  if (part === "pll_recog") return { kinds: ["pll"] };
  return { kinds: part === "f2l_wait" ? ["wait"] : part === "f2l_turn" ? ["way", "choice"] : part === "cross" ? ["cross-stop", "cross"] : [] };
}
export const hasMoments = (w: Weakness): boolean => wantedFor(w).kinds.length > 0;
