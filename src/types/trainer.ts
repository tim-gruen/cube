/**
 * Data model for the Case Trainer (plan-trainer.md §5) — targeted sub-state
 * drills (cross for now; xcross/pair/... arrive with later phases).
 *
 * The defining property of an attempt vs. a SolveRecord: the scramble was
 * GENERATED to have a known exact optimal solution length for the trained
 * target, so every attempt carries its own optimal count and the verdict
 * (overhead over optimal) is a stored fact, not a later re-computation.
 */

import type { FlowTry, PllFlowTry } from "../logic/algDrill/flow";
import type { PairStops } from "../logic/f2lDrills/stops";
import type { LastTurn } from "../logic/algDrill/lastTurn";
import type { MoveRecord } from "./session";
import type { RotationRecord } from "./solve";
import type { Face } from "../logic/stageDetection/lastLayerShared";
import type { XCrossSlot, XXCrossPair } from "../logic/trainer/xcrossFrames";
/** Roux second-block square side (front / back). */
export type RouxSsSide = "front" | "back";

/** Which sub-state the trainer drills. CFOP family: cross…eocross; Roux family: fs (first square), fb (first block), fbdr (FB + DR edge), ss (second square), cmll (last-layer corners, case-based), eolr (EO + LR edges). */
export type TrainerType =
  | "cross"
  | "cross-case"
  /** Crosses that need one idea: one edge in and a wrong one along; the bottom turned first (logic/crossTraining/ideaDrill). */
  | "cross-along"
  | "cross-bottom"
  /** The cross, and saying where one corner is afterwards; the same with its edge (logic/crossTraining/follow). */
  | "cross-corner"
  | "cross-edge"
  /** The cross and any one pair (logic/crossTraining/firstPair). */
  | "cross-pair"
  /** The cross and any two pairs. */
  | "cross-pairs"
  | "xcross"
  | "xxcross"
  | "pair"
  | "eocross"
  | "f2l"
  | "f2l-case"
  | "fb"
  | "fs"
  | "fbdr"
  | "ss"
  | "cmll"
  | "eolr"
  | "lse"
  | "eoline"
  | "zz-block"
  | "oll"
  | "pll"
  | "sb-ls"
  /** The lookahead drill (pages/LookaheadPage): a whole F2L to a beat. A page of its own, not one of the Steps. */
  | "lookahead"
  /** The exercises of the algorithm page (pages/TrainingPage), none of them one of the Steps: a few turns out of an algorithm; the U turn after a PLL; cases that look alike; any case from two sides; the last pair into the OLL without a stop. */
  | "alg-part"
  | "last-turn"
  | "ll-alike"
  /** One repetition of a few turns (components/turning/TurnDrill): `caseName` the turns, `slot` the part of the drill ("slow", "faster", "inside"). */
  | "turns"
  | "ll-see"
  | "ll-flow"
  | "ll-flow-pll";

export interface TrainerAttempt {
  id: string;
  /** Wall-clock end time (Date.now()) — for history display/ordering. */
  endedAt: number;

  // What was trained
  type: TrainerType;
  /** The face whose cross the scramble was generated for (and detection watched). */
  face: Face;
  /** Which F2L slot (xcross/pair), slot pair (xxcross), side (roux), block (zz) or CMLL group was targeted. */
  slot?: XCrossSlot | XXCrossPair | RouxSsSide | string;
  /** F2L multi-pair drills: all trained slots (detection scope on retry, list display). */
  slots?: XCrossSlot[];
  /** The requested difficulty — scrambles are generated with optimal == this. */
  targetLength: number;
  scramble: string;

  // What happened
  timeMs: number;
  /** Raw physical move log of the solving phase only. */
  moves: MoveRecord[];
  /** Grip and timestamped rotations, when the connected cube can record them. */
  startRotation?: string;
  rotations?: RotationRecord[];
  /** Saved review results; older attempts can recompute these from caseState. */
  moveAnalysis?: TrainerMoveAnalysis[];
  optimalSolutions?: string[];
  /** Via collapseIdenticalMoves — the honest "how many moves did I use" count. */
  moveCount: number;
  /** == targetLength (kept explicit so records stay meaningful if generation ever changes). */
  optimalLength: number;
  /** moveCount - optimalLength; 0 == solved optimally. */
  overhead: number;
  /** How many (collapsed) moves failed to reduce the exact cross distance — cross attempts only (needs the TS engine's distance table). */
  wastedMoveCount?: number;
  /** True if the on-demand hint was revealed during this attempt. */
  hintUsed?: boolean;

  // ── Retry pinning of the earlier (pre-cubecore) trainers — kept for old records ──
  /** Engine-encoded cross state right after the scramble — cross attempts. */
  startCrossState?: number;
  /** Native-frame optimal solution of the target state — WASM-backed attempts. */
  nativeTargetSolution?: string;
  /** Pairing only: the goal's insert generator paired with nativeTargetSolution. */
  nativeTargetAppl?: string;
  /** Roux types: face-turn generator of the whole target state — the retry pin. */
  targetGenerator?: string;

  /** Which smart cube (services/cubeRegistry short id), when one was connected. */
  cube?: string;

  // ── cubecore trainers ──
  /** The case (physical cube state right after the scramble), stateCodec-encoded — retry goes back to it from wherever the cube is. */
  caseState?: string;
  /** cubecore FRAMES id the case was built for (which colour down). */
  frameId?: number;
  /** Lookahead: its beat in turns a minute. */
  pace?: number;
  /** Lookahead without a beat (logic/lookahead/steps): which step it was. Absent: to the beat. */
  step?: "find" | "two";
  /** Lookahead: what a missed one was missed for (logic/lookahead/next). */
  missedFor?: string;
  /** Lookahead: help was asked for after so many of `moves` (`hintUsed` then; the turns that asked are left out). */
  askedAt?: number[];
  /** Lookahead, "Find first": the pairs shown for later (logic/lookahead/shown; those turns are left out of `moves`). Empty: it was asked for and not done. */
  shown?: { at: number; slot: "FR" | "FL" | "BR" | "BL"; ms: number }[];
  /** … and how many of them were had when their turn came. */
  hadNext?: { had: number; n: number };
  /** Practised on the screen only (no scramble on the cube) — "Recognize". */
  virtual?: boolean;
  /** Time from the case being there (shown, or scrambled) to the first turn — how fast it was recognised. */
  recognitionMs?: number;
  /** The last-layer / CMLL case it was (e.g. "OLL 27", "T"), when known. */
  caseName?: string;

  // ── Planning and execution (logic/crossTraining) — absent on older records ──
  /** Case ready (scrambled, or shown) → first turn. */
  planMs?: number;
  /** First turn → done. */
  execMs?: number;
  /** Longest time between two finished turns (with pairs: of the cross). */
  longestPauseMs?: number;
  /** plan: planned first, then turned in one go; free: no clock, no pass mark. */
  trainMode?: "free" | "plan";
  /** Plan mode: the time limit in force, in seconds (absent: none). */
  planSeconds?: number;
  /** Plan mode: its pass mark, as it was set at the time. Lookahead: whether the drill passed it. */
  passed?: boolean;
  /** How the length was chosen — "mixed" attempts are compared with each other. */
  difficulty?: "mixed" | "auto" | "fixed";
  /** The same case again: left out of pass rates and levels. */
  retry?: boolean;
  /** last-turn: how the U turn after the PLL went (logic/algDrill/lastTurn). */
  lastTurn?: LastTurn;
  /** ll-alike, ll-see: the case whose algorithm was done instead. */
  did?: string;
  /** ll-see: solved, but with two algorithms where one does it. */
  twoSteps?: true;
  /** ll-flow: the stop before the OLL (logic/algDrill/flow). */
  flow?: FlowTry;
  /** ll-flow-pll: the stop before the PLL. */
  pllFlow?: PllFlowTry;

  /** F2L: the longest stop inside its pairs and how evenly they were turned (logic/f2lDrills/stops). Absent: an older record, or the turns could not be read. */
  pairStops?: PairStops;

  /** Cross + first pair: where the one ended and the other began. `overhead` is the cross's; `timeMs`, `moves` and `moveCount` are both. */
  firstPair?: FirstPair;
  /** Cross + two pairs: the same for the second pair, counted from the end of the first. */
  secondPair?: SecondPair;
  /** Cross + one corner (and its edge): which piece was followed, and the answer. `timeMs`, `moveCount` and `overhead` are the cross's. */
  follow?: Followed;

  /** Cross with one idea (logic/crossTraining/ideaDrill): how much was said before, whether every shortest way has the idea, and the turn of the user's own way that did (as held). */
  idea?: { help: "named" | "told" | "none"; needed: boolean; used?: string };

  /** Plan mode: given up after the first turn (`passed` false; `timeMs` is until the last turn, no result). */
  isDNF: boolean;
}

export interface FirstPair {
  /** Raw turns until the cross was solved, the same as written moves, and their time. */
  crossTurns: number;
  crossMoves: number;
  crossMs: number;
  /** The pair(s) solved at the end, as the cube is held in the attempt's frame. */
  slots: string[];
  /** Index of the pair's first turn, and the wait before it (what counts: firstPair.ts). Null: an xcross. */
  startTurn: number | null;
  waitMs: number | null;
  /** Plan mode: the wait allowed at the time. */
  maxWaitMs?: number;
}

export interface Followed {
  /** The pair the piece belongs to, as the cube is held in the attempt's frame ("FR"). */
  slot: string;
  asked: "corner" | "edge";
  right: boolean;
  /** Where it was when the cross was done ("UFR", "UF"; "FR": in that slot), and where the user said ("low": not on top). Given up: nothing said; before the cross was done no place either. */
  place?: string;
  said?: string;
  /** The cross's part of the attempt: raw turns, written moves, time. */
  crossTurns?: number;
  crossMoves?: number;
  crossMs?: number;
}

export interface SecondPair {
  /** Raw turns until the cross and the first pair were solved. */
  firstTurns: number;
  /** The pair(s) that came after the first. */
  slots: string[];
  /** Index of its first turn, and the wait before it. Null: both pairs were done with the same turn. */
  startTurn: number | null;
  waitMs: number | null;
  /** Plan mode: the wait allowed at the time. */
  maxWaitMs?: number;
}

export interface TrainerMoveAnalysis {
  move: string;
  distBefore: number;
  distAfter: number;
  wasted: boolean;
}
