/**
 * Level targets — what an average at a sub-X level is made of. RULES OF
 * THUMB, labelled as such wherever they are shown: what to train, never a
 * verdict.
 *
 * How they were set (reviewed for the coach). The old table gave stage
 * totals that did sum to the level, but its parts could not be real: a sub-12
 * solve had 0.0 s of waiting between pairs, 0.1 s of OLL recognition, no AUF
 * wait and not one mistake, so the turning targets silently carried all of it
 * (0.21 s a move, slower than a 15 s solver turns) and the coach would have
 * called turning fine and waiting hopeless. Now each level is a full
 * partition of an AVERAGE, in the same parts the facts measure (facts.ts):
 *
 *   - the stage shares stay those usual for CFOP: cross ≈ 12 %, F2L ≈ 52 %,
 *     OLL ≈ 15 %, PLL with AUF ≈ 20 %;
 *   - a gap up to TURN_ALLOWANCE_MS counts as turning, the rest as waiting, so
 *     a 0.5 s look before a pair is 0.2 s of waiting;
 *   - F2L turning is its moves × the time a move takes: 34 × 0.17 s (sub-15),
 *     31 × 0.16 s (sub-12), 28 × 0.16 s (sub-10);
 *   - an average holds some mistakes and some AUF hesitation at every level.
 *
 * `LEVEL_PARTS` is the source and sums exactly to the level (tested); the
 * stage totals of the scorecard are derived from it, the allowance for
 * mistakes and AUF shared out over the stages, and sum to the level too.
 *
 * Pure.
 */

export const LEVELS = [20, 15, 12, 10] as const;
export type Level = (typeof LEVELS)[number];

/** An average at the level, ms, part by part. Without mistakes in any but `mistakes`. */
export interface LevelParts {
  cross: number;
  /** Waiting before a pair's first move / between its moves, all four pairs. */
  f2lBetween: number;
  f2lInside: number;
  f2lTurn: number;
  ollRecog: number;
  ollExec: number;
  pllRecog: number;
  /** With the turns of the AUF. */
  pllExec: number;
  /** Waiting around AUF turns. */
  auf: number;
  mistakes: number;
}

export const LEVEL_PARTS: Record<Level, LevelParts> = {
  20: { cross: 2400, f2lBetween: 2500, f2lInside: 800, f2lTurn: 7100, ollRecog: 650, ollExec: 2100, pllRecog: 850, pllExec: 2130, auf: 530, mistakes: 940 },
  15: { cross: 1750, f2lBetween: 1300, f2lInside: 500, f2lTurn: 5850, ollRecog: 400, ollExec: 1750, pllRecog: 500, pllExec: 2050, auf: 350, mistakes: 550 },
  12: { cross: 1350, f2lBetween: 800, f2lInside: 250, f2lTurn: 5000, ollRecog: 250, ollExec: 1550, pllRecog: 350, pllExec: 1800, auf: 250, mistakes: 400 },
  10: { cross: 1170, f2lBetween: 450, f2lInside: 150, f2lTurn: 4450, ollRecog: 170, ollExec: 1360, pllRecog: 250, pllExec: 1570, auf: 190, mistakes: 240 },
};

/** Moves (half turns count one) usual at the level. */
export const LEVEL_MOVES: Record<Level, { cross: number; f2l: number; total: number }> = {
  20: { cross: 8, f2l: 37, total: 68 },
  15: { cross: 7.5, f2l: 34, total: 63 },
  12: { cross: 7, f2l: 31, total: 59 },
  10: { cross: 6.5, f2l: 28, total: 55 },
};

/** How the mistakes and the AUF waits of an average spread over the stages. */
const MISTAKE_SHARE = { cross: 0.1, f2l: 0.6, oll: 0.15, pll: 0.15 };
const AUF_SHARE = { oll: 0.2, pll: 0.8 };

export interface LevelTargets {
  cross: number;
  f2l: number;
  oll: number;
  /** PLL + AUF */
  pll: number;
}

const targetsOf = (p: LevelParts): LevelTargets => {
  const m = (s: keyof typeof MISTAKE_SHARE) => p.mistakes * MISTAKE_SHARE[s];
  return {
    cross: Math.round(p.cross + m("cross")),
    f2l: Math.round(p.f2lBetween + p.f2lInside + p.f2lTurn + m("f2l")),
    oll: Math.round(p.ollRecog + p.ollExec + p.auf * AUF_SHARE.oll + m("oll")),
    pll: Math.round(p.pllRecog + p.pllExec + p.auf * AUF_SHARE.pll + m("pll")),
  };
};

/** Stage totals of an average at the level, mistakes and AUF included: they sum to the level. */
export const LEVEL_TARGETS: Record<Level, LevelTargets> = { 20: targetsOf(LEVEL_PARTS[20]), 15: targetsOf(LEVEL_PARTS[15]), 12: targetsOf(LEVEL_PARTS[12]), 10: targetsOf(LEVEL_PARTS[10]) };

/** The band to aim for: the slowest one that is faster than (or equal to) the usual solve. Without a baseline: sub-20. */
export function autoLevel(medianMs: number | null): Level {
  if (medianMs === null) return 20;
  return LEVELS.find((l) => l * 1000 <= medianMs) ?? 10;
}

/** What is usual for a solver of this average: between two levels in proportion, beyond the table scaled. */
export function typicalAt(averageMs: number): { parts: LevelParts; crossMoves: number; f2lMoves: number } {
  const s = averageMs / 1000;
  const mix = (a: Level, b: Level, t: number) => {
    const keys = Object.keys(LEVEL_PARTS[a]) as (keyof LevelParts)[];
    const parts = Object.fromEntries(keys.map((k) => [k, LEVEL_PARTS[a][k] + (LEVEL_PARTS[b][k] - LEVEL_PARTS[a][k]) * t])) as unknown as LevelParts;
    const mv = (k: "cross" | "f2l") => LEVEL_MOVES[a][k] + (LEVEL_MOVES[b][k] - LEVEL_MOVES[a][k]) * t;
    return { parts, crossMoves: mv("cross"), f2lMoves: mv("f2l") };
  };
  const scaled = (l: Level) => {
    const x = mix(l, l, 0);
    for (const k of Object.keys(x.parts) as (keyof LevelParts)[]) x.parts[k] *= s / l;
    return x;
  };
  if (s >= 20) return scaled(20);
  if (s <= 10) return scaled(10);
  const [a, b] = s >= 15 ? ([20, 15] as const) : s >= 12 ? ([15, 12] as const) : ([12, 10] as const);
  return mix(a, b, (a - s) / (a - b));
}

/** A scorecard row's targets; null: no target for that cell. */
export interface LevelCells {
  totalMs: number;
  lookMs: number;
  pauseMs: number;
  turnMs: number;
  moves: number | null;
}

/**
 * The targets of a scorecard row at a level. `row`: "cross", "f2l-1"…,
 * "f2l" (subtotal), "oll", "pll", "solve". Turn = Total − Look − Pause (it
 * holds the row's share of the allowance for mistakes and AUF).
 */
export function levelCells(row: string, level: Level): LevelCells | null {
  const T = LEVEL_TARGETS[level];
  const P = LEVEL_PARTS[level];
  const M = LEVEL_MOVES[level];
  const cells = (totalMs: number, lookMs: number, pauseMs: number, moves: number | null): LevelCells => ({ totalMs, lookMs, pauseMs, turnMs: totalMs - lookMs - pauseMs, moves });
  if (row === "cross") return cells(T.cross, 0, 0, null);
  if (/^f2l-\d$/.test(row)) return cells(Math.round(T.f2l / 4), Math.round(P.f2lBetween / 4), Math.round(P.f2lInside / 4), Math.round((M.f2l / 4) * 10) / 10);
  if (row === "f2l") return cells(T.f2l, P.f2lBetween, P.f2lInside, M.f2l);
  if (row === "oll") return cells(T.oll, P.ollRecog, 0, null);
  if (row === "pll") return cells(T.pll, P.pllRecog, 0, null);
  if (row === "solve") return cells(level * 1000, P.f2lBetween + P.ollRecog + P.pllRecog, P.f2lInside + P.auf, M.total);
  return null;
}
