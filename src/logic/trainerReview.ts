import { applyMoves, decodeState, FRAMES, parseAlg, view, type State } from "@wodzik/cubecore/core";
import { heldMove, IDENTITY_GRIP, rotateGrip } from "@wodzik/cubecore/bluetooth";
import type { Recording } from "@wodzik/cubecore/timeline";
import type { TrainerAttempt } from "../types/trainer";
import { heldAlg } from "./frameView";
import { collapseRun } from "./moveReduction";
import { frameForBottom, trainerById, type TrainerDef } from "./trainerCatalog";

/** Analysis counts identical runs together, but replay must keep every quarter turn. */
export function reviewSpans(attempt: Pick<TrainerAttempt, "moves">) {
  const spans: { move: string; first: number; last: number }[] = [];
  for (let first = 0; first < attempt.moves.length;) {
    let end = first + 1;
    while (end < attempt.moves.length && attempt.moves[end].move === attempt.moves[first].move) end++;
    const move = collapseRun(attempt.moves[first].move, end - first);
    if (move) spans.push({ move, first, last: end - 1 });
    first = end;
  }
  return spans;
}

export function reviewContext(attempt: TrainerAttempt) {
  const state = attempt.caseState ? decodeState(attempt.caseState) : null;
  if (!state) throw new Error("This older attempt has no saved starting cube state.");
  const def = trainerById(attempt.type);
  if (!def) throw new Error("This trainer is no longer available.");
  const frame = FRAMES.find((f) => f.id === attempt.frameId) ?? frameForBottom(attempt.face);
  const variant = attempt.slot ?? def.variants?.default ?? "";
  const slots = (attempt.slots ?? (def.variants?.label === "Slot" ? [variant] : ["FR"])) as Parameters<TrainerDef["stage"]>[1];
  return { state, def, frame, variant, slots, stage: def.stage(variant, slots) };
}

export interface ReviewTurn {
  move: string;
  t: number;
  raw: number | null;
}

/** Keep even consecutive regrips: merging y + y' would hide real motion and its pauses. */
function recordedTurns(attempt: TrainerAttempt): ReviewTurn[] {
  const tokens: ReviewTurn[] = [];
  let grip = rotateGrip(IDENTITY_GRIP, attempt.startRotation!);
  const rotations = [...(attempt.rotations ?? [])].sort((a, b) => a.after - b.after || a.t - b.t);
  let r = 0;
  for (let i = 0; i <= attempt.moves.length; i++) {
    while (r < rotations.length && rotations[r].after <= i) {
      const rotation = rotations[r++];
      tokens.push({ move: rotation.move, t: rotation.t, raw: null });
      grip = rotateGrip(grip, rotation.move);
    }
    const m = attempt.moves[i];
    if (m) tokens.push({ move: heldMove(m.move, grip), t: m.relativeMs, raw: i });
  }
  return tokens;
}

/** No display reduction or slice reconstruction: recorded turn completion times survive intact. */
export function attemptPlayback(attempt: TrainerAttempt, evenPace = false, fromRaw?: number) {
  const { state, frame } = reviewContext(attempt);
  const branch = fromRaw !== undefined;
  const start = branch ? applyMoves(state, attempt.moves.slice(0, fromRaw).map((m) => m.move).join(" ")) : state;
  const recordedGrip = !branch && attempt.startRotation !== undefined;
  const setup = recordedGrip ? applyMoves(start, attempt.startRotation!) : view(start, frame);
  const tokens: ReviewTurn[] = recordedGrip
    ? recordedTurns(attempt)
    : attempt.moves.slice(fromRaw ?? 0).map((m, i) => ({ move: heldAlg(parseAlg(m.move), frame), t: m.relativeMs, raw: i + (fromRaw ?? 0) }));
  // Cube-move timers record the first completed turn at zero. A lead-in makes
  // that turn visible and seekable without changing any recorded intervals.
  const leadInMs = !branch && !evenPace && (tokens[0]?.t ?? 1) <= 0 ? 500 : 0;
  const origin = branch ? (tokens[0]?.t ?? 0) - 500 : -leadInMs;
  let previous = 0;
  const turns = tokens.flatMap((token, i) => {
    // Gyro arrival and turn completion use different clocks: constrain a rotation to its gap.
    const nextTurn = token.raw === null ? tokens.slice(i + 1).find((t) => t.raw !== null)?.t : undefined;
    const t = evenPace ? (i + 1) * 500 : Math.max(previous, 0, Math.min(token.t, nextTurn ?? Infinity) - origin);
    previous = t;
    return parseAlg(token.move).map((move) => ({ ...token, move, t }));
  });
  const recording: Recording = {
    scramble: [],
    moves: turns.map(({ move, t }) => ({ move, t })),
    totalMs: evenPace || branch ? (turns.at(-1)?.t ?? 0) : Math.max(attempt.timeMs + leadInMs, turns.at(-1)?.t ?? 0),
  };
  return { setup, recording, turns, leadInMs };
}

/** Suggested moves are already written for the training grip. Both branches share this setup. */
export function solutionPlayback(setup: State, solution: string) {
  const moves = parseAlg(solution).map((move, i) => ({ move, t: (i + 1) * 500 }));
  return { setup, recording: { scramble: [], moves, totalMs: moves.at(-1)?.t ?? 0 } satisfies Recording };
}
