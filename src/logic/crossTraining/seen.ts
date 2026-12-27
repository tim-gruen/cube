/**
 * The idea of a better way (ideas.ts) on the cube of an attempt: its sentence,
 * and the position to look at with it, for the picture beside the verdict.
 */

import { type Frame, type State, FRAMES, applyMoves, decodeState, reframe, unreframe } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { CROSS_SIDES, FACE_ORDER, parseTokens, readCross } from "../crossCoach/crossModel";
import { colourName, edgeNames } from "../crossCoach/steps";
import { type IdeaKind, ideaOf } from "./ideas";

export interface SeenIdea {
  /** What to look for, and what the better way does with it. */
  see: string;
  text: string;
  /** The position, and how it is held in the picture. */
  state: State;
  frame: Frame;
  /** The sides whose bottom edges it is about. */
  sides: string[];
  caption: string;
  /** It can be seen before the first turn. Otherwise the position itself tells the first turns of the way. */
  atStart: boolean;
}

/** What to look for when the same cross is to be planned once more; null: saying it would give the beginning of the way away. */
export const lookFor = (idea: SeenIdea | null): string | null => (idea?.atStart ? `${idea.see} Find a shorter way from there.` : null);

/** `way`: a solution of the attempt's cross, lettered for its own hold where it has one. `first`: the kind of cross that costs this user moves. */
export function seenIdea(a: Pick<TrainerAttempt, "caseState" | "frameId">, way: { tokens: readonly string[]; frame?: Frame }, first?: IdeaKind | null): SeenIdea | null {
  const state = a.caseState ? decodeState(a.caseState) : null;
  const frame = way.frame ?? FRAMES.find((f) => f.id === a.frameId);
  if (!state || !frame) return null;
  const held = reframe(state, frame);
  const start = readCross(held);
  if (!start) return null;
  const idea = ideaOf(start, parseTokens(way.tokens), edgeNames(frame), FACE_ORDER.map((f) => colourName(frame.face[f])), first ?? undefined);
  if (!idea) return null;
  const before = way.tokens.slice(0, idea.at).join(" ");
  return {
    see: idea.see,
    text: idea.text,
    state: before ? unreframe(applyMoves(held, before), frame) : state,
    frame,
    sides: idea.edges.map((e) => CROSS_SIDES[e]),
    caption: before ? `Your scramble after ${before}` : "Your scramble",
    atStart: !before,
  };
}
