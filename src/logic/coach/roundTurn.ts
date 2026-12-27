/**
 * One side all the way round: four quarter turns the same way. The one gesture
 * between two blocks (components/coach/SessionMoment), said the same way
 * everywhere, and the one the trainers know (crossTraining/retryGesture) with
 * any side. The cube is afterwards as it was, and nobody does it by accident
 * when putting the cube down or finishing a turn. Turning the top round out of
 * habit does do it, so the turns count only from SETTLE_MS after the moment
 * has appeared.
 *
 * Pure.
 */

export const SETTLE_MS = 800;
const TURNS = 4;
/** Slower than this between two quarters, and it begins again. */
const GAP_MS = 1500;

export interface RoundTurn {
  /** A quarter turn at `t`: the side it is on, and how many of the four are done. */
  push: (move: string, t: number) => { face: string; done: number };
}
/** `from`: when the moment appeared, on the clock of the turns. */
export function roundTurn(from: number): RoundTurn {
  let last: { move: string; t: number } | null = null;
  let done = 0;
  return {
    push(move, t) {
      if (t < from + SETTLE_MS || move.includes("2")) {
        last = null;
        done = 0;
        return { face: move[0], done };
      }
      done = last?.move === move && t - last.t <= GAP_MS && done < TURNS ? done + 1 : 1;
      last = { move, t };
      return { face: move[0], done };
    },
  };
}
export const isRound = (x: { done: number }) => x.done === TURNS;

/** Who turns a side round often turns it a little further. */
export const MORE_MS = 400;
/**
 * Keeps the cube after the fourth quarter until that side has come to rest: a
 * fifth one would be the first turn of the exercise that has just opened.
 * `take`: takes the cube over and returns what gives it back.
 */
export function keepRest(move: string, take: (fn: (move: string) => void) => () => unknown): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const end = () => {
    clearTimeout(timer);
    give();
  };
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(end, MORE_MS);
  };
  const give = take((m) => (m === move ? wait() : end()));
  wait();
}
