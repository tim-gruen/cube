/**
 * Level targets — what an average at a sub-X level is made of. What to train,
 * never a verdict; shown as "typical" (the stages) and "rule of thumb" (the
 * parts inside them).
 *
 * The stage totals are S1 of docs/coach/01-research.md: Feliks Zemdegs' CFOP
 * splits (sub-12 = cross 1.5, F2L 6.0, OLL 1.9, PLL with the last AUF 2.6),
 * each with its recognition. They sum to the level. An expert's estimate, not
 * a measurement: he calls a difference under 20 % (TOLERANCE) not very
 * significant. Sub-20 is not in our notes; it continues the 12 → 15 step.
 *
 * The split inside a stage is ours [P], in the parts the facts measure
 * (facts.ts). The old table could not be real there: its sub-12 solve had 0.0 s
 * of waiting between pairs, no AUF wait and not one mistake. Now:
 *   - a gap up to TURN_ALLOWANCE_MS is turning, the rest waiting, so the 0.6 s
 *     before an OLL of section 8 is 0.3 s of waiting here;
 *   - F2L waiting falls by 20 % from 15 to 12 and by half to 10 (S3's ratios:
 *     our seconds of waiting are not comparable with theirs);
 *   - an average holds some mistakes and some AUF hesitation at every level;
 *   - what is left is turning: F2L 0.16 s a move at 15, 0.14 s at 12.
 *
 * `LEVEL_PARTS` is the source; `LEVEL_TARGETS` adds each stage's share of the
 * mistakes and AUF waits back. Both sum exactly to the level (tested).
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
  20: { cross: 2560, f2lBetween: 2200, f2lInside: 700, f2lTurn: 6560, ollRecog: 700, ollExec: 2115, pllRecog: 950, pllExec: 2815, auf: 500, mistakes: 900 },
  15: { cross: 1944, f2lBetween: 1350, f2lInside: 450, f2lTurn: 5364, ollRecog: 400, ollExec: 1746, pllRecog: 600, pllExec: 2236, auf: 350, mistakes: 560 },
  12: { cross: 1460, f2lBetween: 1070, f2lInside: 350, f2lTurn: 4340, ollRecog: 300, ollExec: 1490, pllRecog: 500, pllExec: 1840, auf: 250, mistakes: 400 },
  10: { cross: 1176, f2lBetween: 700, f2lInside: 200, f2lTurn: 3956, ollRecog: 150, ollExec: 1424, pllRecog: 300, pllExec: 1654, auf: 200, mistakes: 240 },
};

/** Moves (half turns count one) usual at the level: sections 1.2 and 8. */
export const LEVEL_MOVES: Record<Level, { cross: number; f2l: number; total: number }> = {
  20: { cross: 8.5, f2l: 36, total: 72 },
  15: { cross: 8, f2l: 34, total: 66 },
  12: { cross: 7, f2l: 32, total: 62 },
  10: { cross: 6.5, f2l: 30, total: 58 },
};

/** A stage this share off its target is still within what is normal (S1). */
export const TOLERANCE = 0.2;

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
