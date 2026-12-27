/**
 * What to say about a better way, on the cube of an attempt: where the user's
 * own way left it (parting.ts), else the idea in it (ideas.ts), and the
 * position to look at with it, for the picture beside the verdict.
 */

import { type Frame, type Mask, type State, FRAMES, applyMoves, buildMask, decodeState, parseAlg, reframe, unreframe } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { CROSS_SIDES, type CrossState, FACE_ORDER, TOKENS, moveIndex, parseTokens, readCross } from "../crossCoach/crossModel";
import { joined } from "../crossCoach/compare";
import { heldMoves } from "../frameView";
import { colourName, edgeNames } from "../crossCoach/steps";
import { type IdeaKind, ideaOf } from "./ideas";
import { TASK } from "./ideaDrill";
import { partingOf } from "./parting";

export interface SeenIdea {
  /** What to look for, and what the better way does with it. */
  see: string;
  /** `see` where the two ways stand side by side: how far they go together is seen there. */
  seeBeside: string;
  text: string;
  /** `text` there, without what the turns below it show anyway. */
  textBeside: string;
  /** The position, and how it is held in the picture. */
  state: State;
  frame: Frame;
  /** The sides whose bottom edges it is about. */
  sides: string[];
  caption: string;
  /** What to look for when the same cross is to be planned once more; null: saying it would give the beginning of the way away. */
  cue: string | null;
}

/** Only the edges of these sides in colour, and the centres. */
export const edgesOnly = (sides: readonly string[], frame: Frame): Mask => buildMask((_f, c) => (c.kind === "center" || (c.kind === "edge" && sides.some((s) => c.pos[1] === -1 && AT[s][0] === c.pos[0] && AT[s][1] === c.pos[2])) ? "regular" : "ignored"), frame);
/** Where the bottom edge of a side is (x, z). */
const AT: Record<string, readonly [number, number]> = { R: [1, 0], F: [0, 1], L: [-1, 0], B: [0, -1] };

const NUMBERS = ["no", "first turn", "first two turns", "first three turns", "first four turns", "first five turns", "first six turns", "first seven turns"];

const ownTurns = (a: Pick<TrainerAttempt, "moves">, frame: Frame) => joined(heldMoves(parseAlg(a.moves.map((m) => m.move).join(" ")), frame).map(moveIndex)).map((t) => t.move);

/** Where the user's own way left the better one; null: nothing true and useful to say about that. */
function seenParting(a: Pick<TrainerAttempt, "moves" | "isDNF">, held: State, start: CrossState, way: readonly number[], frame: Frame): SeenIdea | null {
  if (a.isDNF || !a.moves.length) return null;
  const own = ownTurns(a, frame);
  const p = partingOf(start, own, way, edgeNames(frame));
  if (!p) return null;
  return {
    see: p.see,
    seeBeside: p.see.replace(/^Your first .*? the same\. Then you /, "You "),
    text: p.text,
    textBeside: p.text,
    state: unreframe(own.slice(0, p.shared).reduce((s, m) => applyMoves(s, TOKENS[m]), held), frame),
    frame,
    sides: p.edges.map((e) => CROSS_SIDES[e]),
    caption: p.shared ? `Your scramble after your ${NUMBERS[p.shared]}` : "Your scramble",
    cue: `${p.see} Find the shorter way.`,
  };
}

/** `way`: a solution of the attempt's cross, lettered for its own hold where it has one. `first`: the kind of cross that costs this user moves. */
export function seenIdea(a: Pick<TrainerAttempt, "caseState" | "frameId" | "moves" | "isDNF">, way: { tokens: readonly string[]; frame?: Frame }, first?: IdeaKind | null): SeenIdea | null {
  const state = a.caseState ? decodeState(a.caseState) : null;
  const frame = way.frame ?? FRAMES.find((f) => f.id === a.frameId);
  if (!state || !frame) return null;
  const held = reframe(state, frame);
  const start = readCross(held);
  if (!start) return null;
  const turns = parseTokens(way.tokens);
  const idea = ideaOf(start, turns, edgeNames(frame), FACE_ORDER.map((f) => colourName(frame.face[f])), first ?? undefined, ownTurns(a, frame));
  // What keeps costing moves is worth more than what did this once, and so is an idea without which no way is as short.
  const parting = idea?.missed || (first && idea?.kind === first) ? null : seenParting(a, held, start, turns, frame);
  if (parting) return parting;
  if (!idea) return null;
  const before = way.tokens.slice(0, idea.at).join(" ");
  return {
    see: idea.see,
    seeBeside: idea.see,
    text: idea.text,
    textBeside: idea.text.replace(/ \S+ puts \S+ in as well\.$/, ""),
    state: before ? unreframe(applyMoves(held, before), frame) : state,
    frame,
    sides: idea.edges.map((e) => CROSS_SIDES[e]),
    caption: before ? `Your scramble after ${before}` : "Your scramble",
    // the task of the exercise: it says that there is such a turn, not which
    cue: idea.drill ? TASK[idea.drill] : before ? null : `${idea.see} Find a shorter way from there.`,
  };
}
