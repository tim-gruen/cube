/**
 * The turns that go on from the one that woke the cube.
 *
 * A cube asleep is woken by turning it, and it takes a second or two until it
 * is connected again. Whoever begins an algorithm with that turn has half of
 * it done by then: the page sees the other half only. Where any turn begins an
 * attempt (a case on the screen, whatever the cube's own state), that was a
 * wrong algorithm with the clock running. Turns already going on when the
 * connection comes are the end of something, not a beginning, until the hands
 * rest. Pages that go by the cube's state do not need this: they plan again
 * from where it is.
 */

/** Nobody has seen the cube come back and begun to turn within this. */
const AT_ONCE_MS = 350;
/** A pause this long, and the next turn is a beginning. */
const REST_MS = 600;

let until = -Infinity;
let going = false;

/** A cube has been connected. */
export function cubeConnected(now = performance.now()): void {
  until = now + AT_ONCE_MS;
  going = false;
}

/** The cube was turned (before anybody else hears of it). */
export function noteWaking(now = performance.now()): void {
  going = now <= until;
  if (going) until = now + REST_MS;
}

/** The turn being handled now belongs to those that woke the cube. */
export const isWakingTurn = (): boolean => going;
