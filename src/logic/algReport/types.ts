/**
 * What the report on the user's algorithms is made of (see report.ts).
 *
 * Pure types.
 */

import type { PairSlot } from "../lookahead/turns";

export type ReportKind = "oll" | "pll" | "f2l";

/**
 * What went wrong in one execution.
 * - undone: turns taken back inside the algorithm; it was then finished.
 * - restarted: begun, taken back to the start, begun again.
 * - wrongAlg: the whole algorithm of another case, then another one.
 * - wrongSide: the right algorithm from the wrong side (a wrong AUF), then another one.
 * - twoSteps: two algorithms for one case (2-look), where the user has no single one for it: time lost, but no failure. In a case they do know, the first of the two was the wrong one.
 * - broke: it fell apart, and the case was finished in another way.
 * - auf: the top turned further than needed before it, or back again.
 * - lastTurn: the same with the last turn of a PLL.
 * - stopped: nothing wrong, but the hands stood still in the middle for much longer than they usually do there.
 * - pair (F2L): a pair put in the wrong slot or the wrong way round, or taken out again.
 */
export type FaultKind = "undone" | "restarted" | "wrongAlg" | "wrongSide" | "twoSteps" | "broke" | "auf" | "lastTurn" | "stopped" | "pair";
/** An algorithm that goes wrong; the others are about the top layer or about hesitating. */
export const IN_ALGORITHM: ReadonlySet<FaultKind> = new Set(["undone", "restarted", "wrongAlg", "wrongSide", "broke", "pair"]);

export interface Fault {
  kind: FaultKind;
  /** The time it took: what the same execution would not have needed. */
  ms: number;
  /** Raw moves of the solve (record.moves), inclusive. */
  from: number;
  to: number;
  /** The written turn (index in the tokens of the row's algorithm) that was due. */
  token?: number;
  /** wrongAlg, twoSteps: the case whose algorithm it was. */
  did?: string;
}

/** One OLL, PLL or pair of one solve. */
export interface Execution {
  solve: string;
  at: number;
  /** The whole solve, ms. */
  solveMs: number;
  kind: ReportKind;
  name: string;
  /** F2L: the slot as held; null: the gyroscope does not say. */
  slot: PairSlot | null;
  /** Its turns without the top turned before and after and without what was undone, the same from all four sides. Two executions with one key turned the same algorithm. */
  key: string;
  /** Turned to its end the way it is written, in one go. */
  whole: boolean;
  /** The step's begin → the algorithm's first turn: seeing the case, and the top turned before it. */
  seeMs: number;
  /** First turn of the algorithm → its last one. */
  turnMs: number;
  /** Quarter turns of the top before the algorithm. */
  top: number;
  /** Raw moves of the solve: the algorithm's first and last turn. */
  from: number;
  to: number;
  /** Its turns, lettered with the cross down. */
  turns: { move: string; at: number }[];
  /** Stretches of them (inclusive) after which the cube was as before. */
  undone: { from: number; to: number }[];
  /** The hold at the first turn, as quarter turns (y) from the cross-down frame; null: not known. */
  side: number | null;
  faults: Fault[];
}

export type Confidence = "clear" | "likely" | "unsure";

/** An algorithm's own time against what is fair. */
export interface Pace {
  /** Median of the executions in one go, first turn → last turn. */
  medianMs: number;
  /** Half of them are within these. */
  spreadMs: [number, number];
  /** Written turns a second (a half turn is one). */
  tps: number;
  /** What these turns take this user where nothing is wrong: from the finger model, scaled to all their algorithms but this one. */
  fairMs: number;
  /** The same at the pace of the goal. */
  goalMs: number;
  /** Share over (+) or under (−) fair, pulled towards 0 as far as few or uneven executions ask for; with its 90 % interval. */
  over: number;
  overRange: [number, number];
  confidence: Confidence;
}

export interface Stop {
  /** Index in `tokens`. */
  token: number;
  /** The turn as written, and the turns around it. */
  move: string;
  around: string;
  /** Usual time to this turn, and what is usual for such a turn. */
  ms: number;
  usualMs: number;
  /** Executions it was slow in, of how many. */
  times: number;
  of: number;
}

export interface AlgReportRow {
  kind: ReportKind;
  name: string;
  slot: PairSlot | null;
  /** The algorithm as it was turned most often; "" when none was turned to its end. */
  alg: string;
  tokens: string[];
  /** Listed in the app's sets; else its turns as the cube reported them. F2L: never; `alg` is only the way it was turned most often. */
  listed: boolean;
  /** Times the case came up, and those turned with `alg` in one go. */
  n: number;
  timed: number;
  /** How often the case comes up in a solve: by theory (OLL, PLL), by the user's own solves (F2L). */
  chance: number;
  /** Null: never turned in one go. */
  pace: Pace | null;
  /** Shortcuts of `pace` for a list. */
  medianMs: number | null;
  fairMs: number | null;
  /** The step's begin → the first turn, and how much more than usual for this kind, pulled in like `over`. */
  seeMs: number;
  seeOverMs: number;
  seeConfidence: Confidence;
  /** Executions with an algorithm that went wrong. */
  failures: number;
  /** Every fault, by kind (a wrong AUF and a stop too). */
  failureKinds: Partial<Record<FaultKind, number>>;
  /** The likeliest failure rate, pulled towards the user's usual one, with its 90 % interval. */
  failureRate: number;
  failureRange: [number, number];
  /** How sure it is that it fails more often than their other algorithms. */
  failureConfidence: Confidence;
  /** Where it goes wrong: the written turn, when most of its slips have one. */
  slipAt: { token: number; move: string; times: number } | null;
  /** Where it stands still in most executions. */
  stop: Stop | null;
  /** Lost a solve, on average: (slow turning + late seeing + faults) × chance. */
  lossPerSolveMs: number;
  loss: { turning: number; seeing: number; faults: number };
  /** Of the largest part of the loss. */
  confidence: Confidence;
  /** The solves behind it, the slowest first. */
  solves: string[];
}
