/**
 * The cross as a coach goes through it: where it stopped and what had to be
 * known there, what the shorter one does, and where the first pair's corner
 * went meanwhile. Sentences only say what these turns do to these pieces.
 *
 * Pure. `state`: the cube before the cross; `tokens`: its turns, lettered as it
 * is held in `frame`.
 */

import { type Face, type Frame, type State, applyMoves, reframe, view } from "@wodzik/cubecore/core";
import { CROSS_SIDES, D, FACE_ORDER, faceOf, isCrossDone, parseTokens, readCross, turnAll } from "../crossCoach/crossModel";
import { capital, colourName, edgeNames, edgeSteps, listed } from "../crossCoach/steps";
import type { SolutionStep } from "../crossCoach/types";
import { type IdeaKind, ideaOf } from "../crossTraining/ideas";
import { cornerSlot, pairAt } from "../f2lPatterns/where";
import type { PairSlot } from "../lookahead/turns";

/** By cubecore's edge positions: UR UF UL UB DR DF DL DB FR FL BL BR. */
const EDGE_AT = [
  "on top on the right",
  "on top in front",
  "on top on the left",
  "on top at the back",
  "at the bottom on the right",
  "at the bottom in front",
  "at the bottom on the left",
  "at the bottom at the back",
  "in the front right slot",
  "in the front left slot",
  "in the back left slot",
  "in the back right slot",
];
/** By cubecore's corner positions: URF UFL ULB UBR, DFR DLF DBL DRB. */
const CORNER_AT = ["front right", "front left", "back left", "back right"];

export interface CrossStop {
  text: string;
  steps: SolutionStep[];
  /** The sides whose bottom edges came next; []: only the cross as a whole had to be turned home. */
  edges: Face[];
}
/** The stop before turn `i`. Null: these turns do not solve the cross. */
export function crossStopAt(state: State, tokens: readonly string[], i: number, frame: Frame): CrossStop | null {
  const start = readCross(reframe(state, frame));
  const moves = parseTokens(tokens);
  if (!start || !isCrossDone(turnAll(start, moves))) return null;
  const step = edgeSteps(start, moves).find((s) => s.to > i);
  // turns that got nothing in are no plan to learn
  if (!step || (!step.arrive.length && moves.slice(i, step.to).some((m) => faceOf(m) !== D))) return null;
  const names = edgeNames(frame);
  const due = tokens.slice(i, step.to).join(" ");
  const steps = [
    { from: 0, to: i, label: "Up to the stop" },
    { from: i, to: step.to, label: step.arrive.length ? `${capital(listed(step.arrive.map((e) => names[e])))}` : "The cross turned home" },
  ];
  if (!step.arrive.length) return { text: `The edges were in already, and only ${due} was left to turn them home. Plan the last turn together with the others.`, steps, edges: [] };
  const [a, b] = step.arrive;
  // on top and at the bottom one sees at once whether it lies right
  const at = (e: number) => `${EDGE_AT[start[e] >> 1]}${start[e] >> 1 < 8 && start[e] % 2 ? ", the wrong way round" : ""}`;
  const was = b === undefined ? `Before the first turn it was ${at(a)}` : `Before the first turn ${names[a]} was ${at(a)}, and ${names[b]} ${at(b)}`;
  return { text: `What you had to know there: ${listed(step.arrive.map((e) => names[e]))}, with ${due}. ${was}.`, steps, edges: step.arrive.map((e) => CROSS_SIDES[e]) };
}

/** What to look for to find the shorter way oneself. Null: nothing that can be said in a sentence. */
export function crossIdea(state: State, tokens: readonly string[], frame: Frame, first?: IdeaKind, own: readonly string[] = []): { text: string; edges: Face[]; kind: IdeaKind } | null {
  const start = readCross(reframe(state, frame));
  const idea = start && ideaOf(start, parseTokens(tokens), edgeNames(frame), FACE_ORDER.map((f) => colourName(frame.face[f])), first, parseTokens(own));
  return idea && { text: `${idea.see} ${idea.text}`, edges: idea.edges.map((e) => CROSS_SIDES[e]), kind: idea.kind };
}

export interface Journey {
  text: string;
  /** So many turns of the cross came after the last one that moved it. */
  still: number;
}
/**
 * Where the pair's corner went while the cross was turned; `slot` as held in
 * `frame`. A corner that ended in its own slot needs no looking for: then it
 * is the edge.
 */
export function pieceJourney(state: State, tokens: readonly string[], slot: PairSlot, frame: Frame): Journey | null {
  let s = view(state, frame);
  const at = [pairAt(s, slot)];
  for (const t of tokens) at.push(pairAt((s = applyMoves(s, t)), slot));
  if (at.some((p) => !p)) return null;
  const edge = cornerSlot(at.at(-1)!) === slot;
  const colour = (f: string) => colourName(frame.face[f as Face]);
  const place = at.map((p) => (edge ? p!.edge >> 1 : Math.floor(p!.corner / 3)));
  const lies = (p: number) => (edge ? EDGE_AT[p] : p < 4 ? `on top at the ${CORNER_AT[p]}` : `in the ${CORNER_AT[p - 4]} slot`);
  const to = (from: number, p: number) => {
    const up = from < 4 ? "" : "up ";
    if (edge) return p < 4 ? `${up}to the ${["right", "front", "left", "back"][p]}` : p < 8 ? "down to the bottom" : `into the ${EDGE_AT[p].slice(7)}`;
    return p < 4 ? `${up}to the ${CORNER_AT[p]}` : `${from < 4 ? "down " : ""}into the ${CORNER_AT[p - 4]} slot`;
  };
  const moved = tokens.flatMap((t, i) => (place[i] === place[i + 1] ? [] : [{ t, i }]));
  const name = edge ? `Its corner was in the slot already, so it was the ${colour(slot[0])}-${colour(slot[1])} edge you needed. It` : `Its ${colour("D")}-${colour(slot[0])}-${colour(slot[1])} corner`;
  const last = moved.at(-1);
  if (!last) return { text: `${name} was ${lies(place[0])} from the start, and no turn of the cross moved it.`, still: tokens.length };
  const way =
    moved.length < 3
      ? `${moved.map(({ t, i }) => `${t} took it ${to(place[i], place[i + 1])}`).join(", ")}.`
      : `The cross moved it ${moved.length} times, last ${to(place[last.i], place.at(-1)!)} with ${last.t}.`;
  const still = tokens.length - 1 - last.i;
  return { text: `${name} began ${lies(place[0])}. ${way}${still ? ` It then lay still for the last ${still === 1 ? "turn" : `${still} turns`} of the cross.` : " That was the last turn of the cross."}`, still };
}
