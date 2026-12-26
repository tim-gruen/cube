import { applyMoves, decodeState, FRAMES, parseAlg, view, type Frame } from "@wodzik/cubecore/core";
import { heldMove, IDENTITY_GRIP, rotateGrip } from "@wodzik/cubecore/bluetooth";
import type { Recording } from "@wodzik/cubecore/timeline";
import type { TrainerAttempt, TrainerMoveAnalysis } from "../types/trainer";
import { heldAlg } from "./frameView";
import { collapseRun } from "./moveReduction";
import type { CrossComparison } from "./crossCoach/compare";
import type { CoachedSolution, SolutionStep } from "./crossCoach/types";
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

/** One solution the review can show, from the case on. */
export interface ReviewSolution {
  /** As held in `frame` — left out: the attempt's. */
  tokens: string[];
  steps?: SolutionStep[];
  frame?: Frame;
  /** The colour in front, when it isn't the attempt's: the cube has to be turned first. */
  front?: string;
  /** Why this one ("no B or L moves"). */
  reasons?: string[];
  /** Opened with this many of the moves made: the user asked "and from here?". */
  startAt?: number;
}

/** Same letters with another front are another solution. */
export const solutionKey = (s: ReviewSolution): string => `${s.front ?? ""}|${s.tokens.join(" ")}`;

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

/**
 * All solutions to offer, the answer to "what should I have done?" first, each once.
 *
 * With a coach (the cross): his, easiest first — but when the user's way left
 * one of them, that one, because it's the one the advice is about
 * (`comparison`). Without: the user's own way put right, then the shortest.
 */
export function reviewSolutions({ coached = [], comparison = null, repaired = null, optimal }: {
  coached?: readonly CoachedSolution[];
  comparison?: CrossComparison | null;
  repaired?: ReviewSolution | null;
  optimal: readonly string[];
}): ReviewSolution[] {
  const first = comparison && !comparison.right && comparison.divergedAt !== null ? comparison.closest : 0;
  const all: ReviewSolution[] = coached.length
    ? [coached[first], ...coached.filter((_, i) => i !== first)].map(({ tokens, steps, reasons, frame, front }) => ({ tokens, steps, reasons, frame, front }))
    : [...(repaired ? [repaired] : []), ...optimal.map((alg) => ({ tokens: alg.split(/\s+/).filter(Boolean) }))];
  const seen = new Set<string>();
  return all.filter((s) => s.tokens.length > 0 && !seen.has(solutionKey(s)) && !!seen.add(solutionKey(s)));
}

const count = (n: number, what = "move") => `${n} ${what}${n === 1 ? "" : "s"}`;

export interface ReviewVerdict {
  title: string;
  detail: string | null;
  /** The one of your moves (spans) where it went another way; null: none, or not known. */
  at: number | null;
}

/** The answer in words: how it compares, and where it went another way — the coach's word for it when there is one. */
export function reviewVerdict({ made, fewest, analysis, spans = [], comparison = null, preview = false }: {
  made: number;
  /** 0: not known (a case solved by algorithm). */
  fewest: number;
  analysis: readonly TrainerMoveAnalysis[];
  /** Of the attempt — the comparison counts the cube's turns, the review runs of them. */
  spans?: readonly { first: number; last: number }[];
  comparison?: CrossComparison | null;
  preview?: boolean;
}): ReviewVerdict {
  if (preview) return { title: fewest > 0 ? `${count(fewest)} from here` : "From here", detail: null, at: null };
  const compared = made <= fewest ? `${count(made)}, the fewest there are` : `You took ${count(made)}, ${fewest} would do`;
  if (comparison) {
    const left = comparison.right ? null : comparison.divergedAt;
    const at = left === null ? -1 : spans.findIndex((s) => left <= s.last);
    // Told to keep it, "7 would do" is no news.
    return { title: comparison.right && made > fewest ? `You took ${count(made)}` : compared, detail: comparison.advice, at: at < 0 ? null : at };
  }
  if (fewest <= 0) return { title: `You took ${count(made)}`, detail: null, at: null };
  const at = made <= fewest ? null : divergence(analysis);
  if (at === null) return { title: compared, detail: null, at };
  const move = analysis[at].move;
  if (at === 0) return { title: compared, detail: `Your first move, ${move}, brought it no closer.`, at };
  return { title: compared, detail: `${at === 1 ? "Your first move was" : `Your first ${at} moves were`} right. Then ${move} brought it no closer.`, at };
}
