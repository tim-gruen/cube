/**
 * Stepping through a solution (components/player/StepPlayer): the solution in
 * chunks, which chunk the next move is in, and what playing does at each beat.
 *
 * Playing is a row of single steps with a stop between them, never a film:
 * at every beat one move is turned, then the cube stands still until the next.
 * So the player only ever asks "and now?" (`nextBeat`), from where it stands.
 *
 * PURE FUNCTIONS — the clock and the cube are the component's.
 */

/**
 * A chunk of a solution, tokens [from, to). The coach engine's SolutionStep
 * (docs/coach/00-roadmap.md) — written out here so the player has no
 * dependency on the engine; the two are the same shape.
 */
export interface SolutionStep {
  from: number;
  to: number;
  label: string;
}

/** A chunk as shown; `label` null: moves no step speaks for. */
export interface Chunk {
  from: number;
  to: number;
  label: string | null;
}

/**
 * The tokens in chunks: every token in exactly one, in order. Steps that
 * overlap, run past the end or leave gaps are made to fit (moves between two
 * steps get a chunk without a label) — a wrong label is a nuisance, a move
 * missing from the solution would be worse.
 */
export function chunksOf(tokenCount: number, steps?: readonly SolutionStep[]): Chunk[] {
  if (tokenCount <= 0) return [];
  const chunks: Chunk[] = [];
  let at = 0;
  for (const s of [...(steps ?? [])].sort((a, b) => a.from - b.from || a.to - b.to)) {
    const from = Math.max(at, Math.trunc(s.from));
    const to = Math.min(tokenCount, Math.trunc(s.to));
    if (!(to > from)) continue;
    if (from > at) chunks.push({ from: at, to: from, label: null });
    chunks.push({ from, to, label: s.label });
    at = to;
  }
  if (at < tokenCount) chunks.push({ from: at, to: tokenCount, label: null });
  return chunks;
}

/** The chunk of the move due after `done` moves (all done: the last one); -1 with no moves. */
export function chunkAt(chunks: readonly Chunk[], done: number): number {
  const i = chunks.findIndex((c) => done >= c.from && done < c.to);
  return i >= 0 ? i : chunks.length - 1;
}

/** What is being played: moves [from, to), once or round and round. */
export interface PlayRange {
  from: number;
  to: number;
  loop: boolean;
}

/** Where to start playing `range` from: where the cube is if that's inside it, else its start. */
export const playStart = (done: number, range: PlayRange): number => (done >= range.from && done < range.to ? done : range.from);

/** One beat of playing: turn the next move, go back to the start of the loop, or stop. */
export function nextBeat(done: number, range: PlayRange): { do: "step" } | { do: "jump"; to: number } | { do: "stop" } {
  if (range.to <= range.from) return { do: "stop" };
  if (done >= range.from && done < range.to) return { do: "step" };
  if (done >= range.to && !range.loop) return { do: "stop" };
  return { do: "jump", to: range.from };
}

/** Seconds a move, turn and stop together. */
export const PACES = [3, 2, 1.5, 1, 0.7] as const;
export const DEFAULT_PACE = 2;

/** A stored pace, or the default for anything else. */
export function readPace(stored: string | null): number {
  const n = Number(stored);
  return (PACES as readonly number[]).includes(n) ? n : DEFAULT_PACE;
}

export const isHalfTurn = (token: string): boolean => /2'?$/.test(token);

/**
 * How long a turn is animated, ms: a half turn longer than a quarter (one
 * sweep at about the same speed, so it reads as one move), and never so long
 * that no stop is left before the next one.
 */
export function turnMs(token: string, paceSeconds: number): number {
  return Math.round(Math.min(isHalfTurn(token) ? 750 : 450, paceSeconds * 1000 * 0.6));
}
