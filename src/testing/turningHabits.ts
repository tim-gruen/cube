/**
 * Turning habits put onto a made-up history (syntheticHistory.ts), as a smart
 * cube with a gyroscope would have recorded it. DEV ONLY, for turnSpeed.
 */

import type { SolveRecord } from "../types/solve";
import { faceOf, parseTokens, tokensOf } from "../logic/crossCoach/crossModel";
import { addedTurning } from "../logic/crossCoach/effort";
import { rng } from "./syntheticHistory";

/** White down, green in front: how the made-up solves are held. */
const HELD = "z2";
/** The physical face at each held one, in that grip. */
const AS_HELD: Record<string, string> = { U: "D", D: "U", R: "L", L: "R", F: "F", B: "B" };

export interface Habits {
  /** "F D": turning D after F takes this many times as long. */
  slow?: Record<string, number>;
  /** "D'": this turn takes so many times as long after any turn. */
  slowTurn?: Record<string, number>;
  /** "U2": the second quarter comes this long after the first, ms (else about 60). */
  second?: Record<string, number>;
  /** How far every pair of turns strays from the model of its own, as people's do (0.08 = 8 %). */
  own?: number;
  /** Turning follows the finger model, not one speed for all. */
  model?: boolean;
  seed?: number;
}

/** The same solves with these habits in their times, and the grip recorded. `factors`: what each pair ("F D") came out at. */
export function withHabits(solves: readonly SolveRecord[], { slow = {}, slowTurn = {}, second = {}, own = 0, model = false, seed = 1 }: Habits = {}): { solves: SolveRecord[]; factors: Map<string, number> } {
  const r = rng(seed);
  const factors = new Map<string, number>();
  const factorOf = (last: number, move: number) => {
    const key = tokensOf([last, move]).join(" ");
    if (!factors.has(key)) factors.set(key, Math.exp(r.normal() * own) * (slow[key] ?? 1) * (slowTurn[tokensOf([move])[0]] ?? 1));
    return factors.get(key)!;
  };
  const out = solves.map((s) => {
    // Half turns joined: which turn each raw move belongs to.
    const turns: { move: number; first: number }[] = [];
    s.moves.forEach((m, i) => {
      const move = parseTokens([AS_HELD[m.move[0]] + m.move.slice(1)])[0];
      const last = turns.at(-1);
      if (last?.move === move && last.first === i - 1) last.move = faceOf(move) * 3 + 1;
      else turns.push({ move, first: i });
    });
    const longer = new Map<number, number>();
    turns.forEach(({ move, first }, k) => {
      if (k === 0) return;
      const last = turns[k - 1].move;
      // The turn itself, without the wait there may be before it.
      const gap = Math.min(s.moves[first].relativeMs - s.moves[first - 1].relativeMs, 250);
      longer.set(first, gap * (factorOf(last, move) * (model ? 0.35 + 0.65 * addedTurning(turns[k - 2]?.move, last, move) : 1) - 1));
    });
    for (const { move, first } of turns) {
      const ms = second[tokensOf([move])[0]];
      if (ms) longer.set(first + 1, ms * Math.exp(r.normal() * 0.2) - (s.moves[first + 1].relativeMs - s.moves[first].relativeMs));
    }
    let shift = 0;
    const moves = s.moves.map((m, i) => {
      shift += longer.get(i) ?? 0;
      const relativeMs = Math.round(m.relativeMs + shift);
      return { ...m, relativeMs, timestamp: s.timerStartedAt + relativeMs };
    });
    return { ...s, moves, startRotation: HELD, rotations: [] };
  });
  return { solves: out, factors };
}
