/**
 * "How do I do that?" for every pattern: at most three things to do with
 * the hands or the eyes (or one cue where knowing it is enough), the practice
 * that goes with it, and what counts as done. Never a goal as advice ("look
 * ahead more").
 *
 * All of these texts are here and nowhere else, under keys that stay as they
 * are, so that a catalogue shared with the rest of the app can take them over:
 * whoever shows a pattern asks `howTo(key, …)`.
 *
 * Pure.
 */

import type { PairSlot } from "../lookahead/turns";
import { SLOT_WORDS } from "./held";

export type WeaknessKey =
  /** One slot (as held) comes late; both at the back do. */
  | "f2l-slot"
  | "f2l-back"
  /** Where the pieces were: in the slot at the back left, in another slot. */
  | "f2l-hidden"
  | "f2l-stuck"
  /** When it breaks down: at this pair of the four, after …, from this beat on. */
  | "f2l-order"
  | "f2l-after-long"
  | "f2l-after-back"
  | "f2l-after-rotation"
  | "f2l-pace"
  /** Turns that achieve nothing; a pair put in wrong or taken out again. */
  | "f2l-filler"
  | "f2l-wrong"
  /** No good solution: of a case, of a pair with a stuck piece. */
  | "f2l-case"
  | "f2l-stuck-turns";

export interface HowTo {
  /** One: a cue. More: in this order. */
  steps: readonly string[];
  /** What the button starts, and how much of it. */
  practice: string;
  /** What counts as done. */
  done: string;
}
export interface HowToContext {
  slot?: PairSlot;
  /** 1 … 4. */
  order?: number;
  /** The beat it still held at, and the one it broke at. */
  holds?: number;
  breaks?: number;
}

/** Tries in a set. */
export const SET = 10;
/** Share of the pairs in question that have to come in time. */
export const GOAL = 0.8;
/** Tries of a set at a beat that have to pass. */
export const PASSES = 7;

export const ORDER_WORDS = ["first", "second", "third", "last"] as const;
const inTime = (pairs: string) => `Done when 8 in 10 of ${pairs} come in time.`;
const tries = (what: string) => `${SET} tries of the lookahead drill, ${what}.`;

export function howTo(key: WeaknessKey, c: HowToContext = {}): HowTo {
  const slot = c.slot ? SLOT_WORDS[c.slot] : "";
  switch (key) {
    case "f2l-slot":
      return {
        steps:
          c.slot?.[0] === "B"
            ? ["As soon as a pair is joined on top, stop watching it. Your hands can put it in alone.", "Scan the top layer, then the two front slots. A piece you find in neither is at the back.", `Pick the ${slot} corner first, then its edge, and keep your eyes on the corner until you turn it.`]
            : ["As soon as a pair is joined on top, stop watching it. Your hands can put it in alone.", `Look for the ${slot} corner on top, then for the edge with the same two side colours.`, "Keep your eyes on that corner until you turn it."],
        practice: tries(`with a harder ${slot} pair`),
        done: inTime(`the ${slot} pairs`),
      };
    case "f2l-back":
      return {
        steps: ["As soon as a pair is joined on top, stop watching it.", "Scan the top layer, then the two front slots. A piece you find in neither is at the back.", "Take a back pair as soon as you see both of its pieces on top. Don’t save it for the end."],
        practice: tries("with harder pairs at the back"),
        done: inTime("the pairs at the back"),
      };
    case "f2l-hidden":
      return {
        steps: ["You see one piece but not its partner? Check the front slots. If it isn’t there, it is at the back left.", "Take another pair first if you see both of its pieces.", "Otherwise bring the hidden piece up: L, a turn of the top, L'."],
        practice: tries("with pieces in the back left slot"),
        done: inTime("those pairs"),
      };
    case "f2l-stuck":
      return {
        steps: ["While a pair goes in, look into the open slots for pieces that don’t belong there.", "Choose as the next pair the one whose insert opens such a slot. It brings the piece up for free."],
        practice: tries("with pieces stuck in other slots"),
        done: inTime("those pairs"),
      };
    case "f2l-order": {
      const k = c.order ?? 2;
      if (k === 1)
        return {
          steps: ["Plan the cross, then pick one corner and its edge, and follow where the cross takes them.", "During the last two turns of the cross look only at that corner.", "Start the pair at once, even if you turn it slowly."],
          practice: `${SET} timed solves.`,
          done: "Done when the first pair starts within 0.8 s of the cross in 8 of them.",
        };
      return {
        steps: [`Before you put the ${ORDER_WORDS[k - 2]} pair in, find one corner for the ${ORDER_WORDS[k - 1]}.`, "Find its edge during the insert.", "You don’t have both when the insert is over? Stop until you do, then go on."],
        practice: tries("one step slower"),
        done: inTime(`the ${ORDER_WORDS[k - 1]} pairs`),
      };
    }
    case "f2l-after-long":
      return {
        steps: ["Once you know how the long pair goes, take your eyes off it. Its last turns are always the same.", "Use them to find the next corner, then its edge."],
        practice: tries("one step slower"),
        done: inTime("the pairs after a long one"),
      };
    case "f2l-after-back":
      return {
        steps: ["Put the back pair in without watching it. You can’t see the slot from there anyway.", "Meanwhile look at the front half of the top and at the front slots."],
        practice: tries("with harder pairs at the back"),
        done: inTime("the pairs after one at the back"),
      };
    case "f2l-after-rotation":
      return {
        steps: ["Find the corner and the edge before you turn the cube, never after.", "Follow the corner with your eyes while the cube turns.", "If both are in view, try the pair from where you are, with L or with the back."],
        practice: tries("one step slower"),
        done: inTime("the pairs you turn the cube for"),
      };
    case "f2l-pace":
      return {
        steps: [`Turn every beat at ${c.holds}, no faster, even in easy cases.`, "Use the time between two beats to look for the next corner.", "You don’t see it? Stop, find it, and go on with the next beat."],
        practice: `${SET} tries of the lookahead drill, beginning at ${c.holds} turns a minute.`,
        done: `Done when ${PASSES} of ${SET} pass.`,
      };
    case "f2l-filler":
      return {
        steps: ["You don’t know the next turn? Keep your hands still.", "Find a corner first, then its edge, then turn.", "Turn the top only when you know where the pair is going to be joined."],
        practice: tries("one step slower"),
        done: `Done when at most 2 of ${SET} have turns for nothing.`,
      };
    case "f2l-wrong":
      return {
        steps: ["Before the first turn compare both side colours of the corner with the edge.", "Before the insert check the slot: its two centres must have the same colours."],
        practice: tries("one step slower"),
        done: `Done when at most 1 of ${SET} has a pair put in wrong or taken out again.`,
      };
    case "f2l-case":
      return {
        steps: ["Step through the better way once and watch where the two pieces go.", "Turn it slowly three times, then at your own speed.", "From now on use it every time, even where your old way feels faster."],
        practice: `${SET} times this case in the algorithm drill.`,
        done: "Done when 5 in a row go through without a wrong turn or a stop.",
      };
    case "f2l-stuck-turns":
      return {
        steps: ["Look first whether another pair’s insert opens the slot the piece is stuck in. Then do that pair first.", "Otherwise turn its partner next to that slot, then take the piece out, so that both meet on top.", "Never take it out before you know where the partner is."],
        practice: tries("with pieces stuck in other slots"),
        done: `Done when ${PASSES} of ${SET} pass.`,
      };
  }
}
