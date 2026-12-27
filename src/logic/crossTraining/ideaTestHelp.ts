import { type Frame, formatMove, transformMoves } from "@wodzik/cubecore/core";
import { MOVES } from "../crossCoach/crossModel";

/** Turns as held, as the cube reports them: quarter turns of its own faces. For tests. */
export const physicalMoves = (moves: readonly number[], frame: Frame): string[] =>
  transformMoves(moves.map((m) => MOVES[m]), frame).flatMap((m) => (m.amount === 2 ? [m.family, m.family] : [formatMove(m)]));
