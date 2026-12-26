/** Slips while the cube is scrambled to a case, and right after. */

/** The next case waits for the hands to be still this long, so a turn too many is not its first mistake. */
export const STILL_MS = 350;

/** Resolves once no turn came for STILL_MS, or nobody waits any more. `lastTurn`: by performance.now(). */
export async function untilStill(lastTurn: () => number, dropped: () => boolean): Promise<void> {
  while (!dropped() && performance.now() - lastTurn() < STILL_MS) await new Promise((done) => setTimeout(done, 50));
}

/** Turns of the solver's scramble to one exact cube. */
export const FULL_LENGTH = 20;

/** Up to this many turns are always taken back: read and done in a moment, and a slip is mostly one or two. */
export const TAKEN_BACK = 4;

/**
 * Whether a new scramble from here is less to turn than the way back: that is
 * the wrong turns and then the rest of this scramble. `anew`: how long a new one
 * is, mostly about as long as this one.
 */
export function anewIsShorter(p: { undo: readonly unknown[]; tokens: readonly string[] }, anew = p.tokens.length): boolean {
  const left = p.tokens.filter((t) => t !== "done").length;
  return p.undo.length > TAKEN_BACK && p.undo.length + left > anew;
}

/** Quarter turns on the way back: fewer after a turn means it is being put right. */
export const quartersBack = (undo: readonly { amount: number }[]): number => undo.reduce((n, m) => n + (Math.abs(m.amount) === 2 ? 2 : 1), 0);

/**
 * One turn too many at the end of a scramble is no start: the hands ran on, and
 * nobody has a plan yet. It is one only if
 * - it came within SLIP_MS of the scramble's last turn (whoever has looked at
 *   the case for longer meant to start: a false start, which counts), and
 * - the very next turn takes it back, within TAKE_BACK_MS.
 */
export const SLIP_MS = 1000;
export const TAKE_BACK_MS = 2000;

/** The turns behind such a slip (mostly none yet); null: the attempt has really begun. `scrambled`: when the scramble's last turn was made. */
export function afterSlip<T extends { move: string; timestamp: number }>(moves: readonly T[], scrambled: number): T[] | null {
  const [slip, back] = moves;
  if (!slip || !back || slip.timestamp - scrambled > SLIP_MS || back.timestamp - slip.timestamp > TAKE_BACK_MS) return null;
  if (slip.move.includes("2") || back.move !== (slip.move.endsWith("'") ? slip.move[0] : `${slip.move}'`)) return null;
  return moves.slice(2);
}
