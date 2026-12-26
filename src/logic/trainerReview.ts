import { applyMoves, decodeState, FRAMES, parseAlg, view, type State } from "@wodzik/cubecore/core";
import { heldMove, IDENTITY_GRIP, rotateGrip } from "@wodzik/cubecore/bluetooth";
import type { Recording } from "@wodzik/cubecore/timeline";
import type { TrainerAttempt, TrainerMoveAnalysis } from "../types/trainer";
import { heldAlg } from "./frameView";
import { collapseRun } from "./moveReduction";
import type { SolutionStep } from "./stepPlayer";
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

/** The coach engine's solution (services/crossCoach, docs/coach/00-roadmap.md) — the same shape, so no dependency on it. */
export interface CoachedSolution {
  tokens: string[];
  alg: string;
  moves: number;
  over: number;
  effort: number;
  reasons: string[];
  steps: SolutionStep[];
}

/** One solution the review can show, from the case on, as held. */
export interface ReviewSolution {
  tokens: string[];
  steps?: SolutionStep[];
  /** Why this one ("no B or L moves"). */
  reasons?: string[];
  /** Opened with this many of the moves made: the user asked "and from here?". */
  startAt?: number;
}

/** Your first move that brought the target no closer: until there you were on a shortest way, from there you weren't. Null: never left it. */
export function divergence(analysis: readonly TrainerMoveAnalysis[]): number | null {
  const i = analysis.findIndex((a) => a.wasted);
  return i < 0 ? null : i;
}

/** Your own moves up to `at`, then the best way on from there. */
export function continued(own: readonly string[], at: number, continuation: string): ReviewSolution {
  const rest = continuation.split(/\s+/).filter(Boolean);
  const steps: SolutionStep[] = [];
  if (at > 0) steps.push({ from: 0, to: at, label: "Your good start" });
  if (rest.length) steps.push({ from: at, to: at + rest.length, label: at > 0 ? "Better from here" : "Better from the start" });
  return { tokens: [...own.slice(0, at), ...rest], steps };
}

const plainSolution = (alg: string): ReviewSolution => ({ tokens: alg.split(/\s+/).filter(Boolean) });

/** All solutions to offer, best answer to "what should I have done?" first, each once. */
export function reviewSolutions({ coached = [], repaired = null, optimal }: { coached?: readonly CoachedSolution[]; repaired?: ReviewSolution | null; optimal: readonly string[] }): ReviewSolution[] {
  const all: ReviewSolution[] = [
    ...coached.map((c) => ({ tokens: c.tokens, steps: c.steps, reasons: c.reasons })),
    ...(repaired ? [repaired] : []),
    ...optimal.map(plainSolution),
  ];
  const seen = new Set<string>();
  return all.filter((s) => {
    const key = s.tokens.join(" ");
    return key !== "" && !seen.has(key) && !!seen.add(key);
  });
}

const count = (n: number, what = "move") => `${n} ${what}${n === 1 ? "" : "s"}`;

/** The answer in words: how it compares, and where it went another way. */
export function reviewVerdict({ made, fewest, analysis, preview = false }: { made: number; fewest: number; analysis: readonly TrainerMoveAnalysis[]; preview?: boolean }): { title: string; detail: string | null } {
  if (preview) return { title: fewest > 0 ? `${count(fewest)} from here` : "From here", detail: null };
  if (fewest <= 0) return { title: `You took ${count(made)}`, detail: null };
  if (made <= fewest) return { title: `${count(made)}, the fewest there are`, detail: null };
  const at = divergence(analysis);
  const title = `You took ${count(made)}, ${fewest} would do`;
  if (at === null) return { title, detail: null };
  const move = analysis[at].move;
  if (at === 0) return { title, detail: `Your first move, ${move}, brought it no closer.` };
  return { title, detail: `${at === 1 ? "Your first move was" : `Your first ${at} moves were`} right. Then ${move} brought it no closer.` };
}
