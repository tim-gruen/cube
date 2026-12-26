/**
 * Asking for something without letting go of the cube: turn the face the cross
 * is on (the bottom one) four times the same way. It always means "this case,
 * but help me": while planning it shows the first move and then a solution,
 * while turning it gives up, afterwards it brings the same case back.
 *
 * Why this one is safe:
 * - Four quarters the same way leave the cube as it was, so nothing is lost.
 * - A scramble never asks for it: it never has the same face twice in a row,
 *   and a half turn is two quarters. Turning too far is put right the other way.
 * - No solution has it, for the same reason: it would be four turns for nothing.
 * - The habit of spinning the top layer does not set it off: it is the other face.
 * - A pause of more than 0.9 s starts the count again.
 */

export const GESTURE_TURNS = 4;
export const GESTURE_GAP_MS = 900;

export interface RetryGesture {
  /** A case is there, or an attempt ended: listen for the `face` (as the cube names it), from the start. */
  arm: (face: string) => void;
  disarm: () => void;
  /** A quarter turn from the cube; true when it completes the gesture. */
  push: (move: string, timestamp: number) => boolean;
}

export function createRetryGesture(): RetryGesture {
  let face: string | null = null;
  let last: { move: string; t: number } | null = null;
  let count = 0;
  const reset = () => {
    last = null;
    count = 0;
  };
  return {
    arm: (f) => {
      face = f;
      reset();
    },
    disarm: () => {
      face = null;
      reset();
    },
    push: (move, t) => {
      if (face === null) return false;
      if (move[0] !== face || move.includes("2")) {
        reset();
        return false;
      }
      count = last && last.move === move && t - last.t <= GESTURE_GAP_MS ? count + 1 : 1;
      last = { move, t };
      if (count < GESTURE_TURNS) return false;
      reset();
      return true;
    },
  };
}

/** The turns before the gesture and those after it; `endedAt`: the time of its last turn. Several turns can come in at once, so it need not be the end of the log. */
export function aroundGesture<T extends { move: string; timestamp: number }>(moves: readonly T[], endedAt: number): { turned: T[]; after: T[] } {
  // Turns that come in at once may have the same time: it is the one that ends four alike.
  const endsFour = (i: number) => moves[i].timestamp === endedAt && i + 1 >= GESTURE_TURNS && moves.slice(i + 1 - GESTURE_TURNS, i).every((x) => x.move === moves[i].move);
  let at = moves.length - 1;
  while (at >= 0 && !endsFour(at)) at--;
  const end = at < 0 ? moves.length : at + 1;
  return { turned: moves.slice(0, Math.max(0, end - GESTURE_TURNS)), after: moves.slice(end) };
}
