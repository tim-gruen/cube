/**
 * Is someone in the middle of an attempt? The app's own notices (a new
 * version, the reminder to back up) ask here and stay away until it is over,
 * and a lost connection is handled differently while the clock runs
 * (hooks/useSmartCube).
 *
 * Every session (state/sessionContext) reports its running clock; the cube's
 * connection reports each turn. Pages that keep their own clock (Versus, the
 * blindfold drills) are covered by the turns: nothing is shown until the cube
 * has been still for REST_MS.
 *
 * A turn costs one number written here; whoever waits looks once a second.
 */

/** The cube has been still for this long: the hands are free. */
export const REST_MS = 6000;
const LOOK_MS = 1000;

const running = new Set<object>();
const starts = new Set<() => void>();
/** Somebody's clock has just begun to run. */
export function onAttemptStart(fn: () => void): () => void {
  starts.add(fn);
  return () => starts.delete(fn);
}
let lastTurn = -Infinity;
let lastBegun = -Infinity;
/** A clock that runs on this long without a turn was forgotten. */
const FORGOTTEN_MS = 60_000;

/** `who` (a session) has its clock running, or not any more. */
export function setAttemptRunning(who: object, on: boolean): void {
  if (!on) return void running.delete(who);
  if (!running.has(who)) lastBegun = performance.now();
  running.add(who);
  for (const fn of [...starts]) fn();
}

export const attemptRunning = (): boolean => running.size > 0;

/** Someone is at it: leaving the page now would cost the attempt. */
export const attemptGoingOn = (now: number): boolean => running.size > 0 && now - Math.max(lastTurn, lastBegun) < FORGOTTEN_MS;

/** The cube was turned (performance.now()). */
export function noteTurn(at: number): void {
  lastTurn = at;
}

/** For how long the cube has not been turned (ms). */
export const stillFor = (now: number): number => now - Math.max(lastTurn, lastBegun);

/** Nothing runs, and the cube has been put down or held still for a while. */
export const betweenAttempts = (now: number): boolean => running.size === 0 && now - lastTurn >= REST_MS;

/** Calls `fn` with betweenAttempts(), now and whenever it changes. */
export function watchBetweenAttempts(fn: (between: boolean) => void): () => void {
  let last: boolean | null = null;
  const look = () => {
    const now = betweenAttempts(performance.now());
    if (now !== last) fn((last = now));
  };
  look();
  const timer = setInterval(look, LOOK_MS);
  return () => clearInterval(timer);
}
