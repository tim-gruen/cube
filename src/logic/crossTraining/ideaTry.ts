/**
 * A try at a cross with one idea (ideaDrill.ts), read from what is saved of
 * it: what it is judged by, the way to show after it, and from many tries
 * whether somebody has the idea already.
 *
 * Pure.
 */

import { type Frame, type State, FRAMES, applyMoves, decodeState, parseAlg, reframe, unreframe } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { rotatedFrame } from "../crossCoach/coach";
import { joined } from "../crossCoach/compare";
import { CROSS_SIDES, type CrossState, TOKENS, moveIndex, readCross, tokensOf } from "../crossCoach/crossModel";
import { colourName, edgeNames } from "../crossCoach/steps";
import { heldMoves } from "../frameView";
import { drillTask, ideaText, ideaTurns, ideaWay, needsIdea } from "./ideaDrill";
import { DRILL_OF, type DrillIdea } from "./ideaText";
import { PASSES_UP, WINDOW } from "./progression";
import type { SeenIdea } from "./seen";

type Kept = Pick<TrainerAttempt, "caseState" | "frameId" | "moves">;

/** The cross of a try and the user's own turns, as held; null: it can't be read. */
function readOwn(a: Kept): { state: State; frame: Frame; held: State; start: CrossState; own: number[] } | null {
  const state = a.caseState ? decodeState(a.caseState) : null;
  const frame = FRAMES.find((f) => f.id === a.frameId);
  if (!state || !frame) return null;
  const held = reframe(state, frame);
  const start = readCross(held);
  return start && { state, frame, held, start, own: joined(heldMoves(parseAlg(a.moves.map((m) => m.move).join(" ")), frame).map(moveIndex)).map((t) => t.move) };
}

/** What is saved with the try. */
export function drillRecord(a: Kept, idea: DrillIdea, help: NonNullable<TrainerAttempt["idea"]>["help"]): NonNullable<TrainerAttempt["idea"]> {
  const r = readOwn(a);
  if (!r) return { help, needed: false };
  const [turn] = ideaTurns(r.start, r.own, idea);
  return { help, needed: needsIdea(r.start, idea), ...(turn && { used: TOKENS[r.own[turn.at]] }) };
}

export interface ShownWay {
  tokens: string[];
  /** When it wants another front. */
  frame?: Frame;
  front?: string;
}

/** The way with the idea in it, from a case; null: no shortest way has it. */
export function drillWay(state: State, frame: Frame, idea: DrillIdea): ShownWay | null {
  const start = readCross(reframe(state, frame));
  const way = start && ideaWay(start, idea);
  if (!way) return null;
  const turned = way.rotation ? rotatedFrame(frame, way.rotation) : null;
  return { tokens: tokensOf(way.moves), ...(turned && { frame: turned, front: colourName(turned.face.F) }) };
}

/** What to ask before the first turn. */
export function drillAsk(state: State, frame: Frame, idea: DrillIdea, help: NonNullable<TrainerAttempt["idea"]>["help"]): string | null {
  const start = readCross(reframe(state, frame));
  const way = start && ideaWay(start, idea);
  return way ? drillTask(start, idea, help, edgeNames(frame), way) : null;
}

/** After a try: that way, where the turn is in it and what it does. */
export function seenDrill(a: Kept & Pick<TrainerAttempt, "type">): { way: ShownWay; seen: SeenIdea } | null {
  const idea = DRILL_OF[a.type];
  const r = readOwn(a);
  const way = r && idea && ideaWay(r.start, idea);
  if (!way) return null;
  const shown = drillWay(r.state, r.frame, idea)!;
  const names = edgeNames(r.frame);
  const text = ideaText(idea, way.turn, shown.tokens, names);
  const before = tokensOf(way.plain.slice(0, way.turn.at)).join(" ");
  const said = shown.tokens.slice(0, way.turn.at).join(" ");
  return {
    way: shown,
    seen: {
      see: "",
      seeBeside: "",
      text,
      textBeside: text,
      state: before ? unreframe(applyMoves(r.held, before), r.frame) : r.state,
      frame: shown.frame ?? r.frame,
      // The sides are those of the hold it is shown in.
      sides: [way.turn.edge, ...(way.turn.with === undefined ? [] : [way.turn.with])].map((e) => sideIn(r.frame, shown.frame ?? r.frame, CROSS_SIDES[e])),
      caption: said ? `Your scramble after ${said}` : "Your scramble",
      cue: drillTask(r.start, idea, "named", names, way),
    },
  };
}
const sideIn = (from: Frame, to: Frame, side: "U" | "R" | "F" | "D" | "L" | "B"): string => (["R", "F", "L", "B"] as const).find((x) => to.face[x] === from.face[side])!;

// ─── does somebody have it already? ───

/** Ours: so many of the last crosses of 6 that need it, and so many of those done the shortest way or with it. */
const ENOUGH = 12;
const HAS_IT = 8;

/** From crosses with nothing said; null: too few to tell. Passing the last step of the exercise counts as well. */
export function ideaKnown(attempts: readonly TrainerAttempt[], idea: DrillIdea): boolean | null {
  const last = attempts.filter((a) => DRILL_OF[a.type] === idea && a.idea?.help === "none" && !a.retry).slice(-WINDOW);
  if (last.filter((a) => a.passed).length >= PASSES_UP) return true;
  const tries: boolean[] = [];
  for (let i = attempts.length - 1; i >= 0 && tries.length < ENOUGH; i--) {
    const a = attempts[i];
    if (a.type !== "cross" || a.targetLength !== 6 || a.retry || a.hintUsed || a.trainMode !== "plan") continue;
    const r = readOwn(a);
    if (!r || !needsIdea(r.start, idea)) continue;
    tries.push(!a.isDNF && (a.overhead <= 0 || ideaTurns(r.start, r.own, idea).length > 0));
  }
  return tries.length < ENOUGH ? null : tries.filter(Boolean).length >= HAS_IT;
}

/** What comes after an exercise is passed: the other idea, unless it is there already, then the crosses of 6. */
export const afterDrill = (type: TrainerAttempt["type"], attempts: readonly TrainerAttempt[]): "cross-bottom" | "cross" => (type === "cross-along" && !ideaKnown(attempts, "bottom") ? "cross-bottom" : "cross");
