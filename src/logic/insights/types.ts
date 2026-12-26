/**
 * Solve insights — the data model of the per-solve analysis (good / bad
 * verdicts, the time budget, the timeline): the facts of one solve, the
 * baselines built from earlier solves, the verdict items and the constants
 * the thresholds use. See docs/solve-analysis/03-spec.md (sections 3–4).
 *
 * All times are integer milliseconds. Every move index is a RAW index into
 * SolveRecord.moves (the list stage detection walked), never reducedMoves.
 *
 * Pure types and constants — no React, no storage.
 */

import type { PairEfficiency } from "./pairEfficiency";

/** Bump on any change to how facts are computed (facts.ts): the stored cache is dropped. */
export const INSIGHTS_VERSION = 5;
/** Version of the solver facts (cross optimal…), kept in memory only in v1. */
export const SOLVER_FACTS_VERSION = 1;

/** Each gap is split here: up to this much is turning, the rest waiting. */
export const TURN_ALLOWANCE_MS = 300;
/** Solves in a baseline (newest). */
export const BASELINE_WINDOW = 50;
/** Occurrences of one OLL / PLL case in its baseline (newest). */
export const CASE_WINDOW = 20;
/** A baseline judges "vs you" from this many solves on. */
export const MIN_SAMPLES = 5;
/** A baseline of fewer solves is provisional (shown with n=). */
export const PROVISIONAL_BELOW = 12;
/** A case's own numbers are its reference from this many occurrences on. */
export const MIN_CASE_SAMPLES = 3;
/** Nothing under this is a verdict. */
export const MIN_LOSS_MS = 500;
/** A ✗ needs this many MADs over the median, a ✓ this many under. */
export const BAD_MADS = 2;
export const GOOD_MADS = 1;
/** Undone moves / AUF fumbles in one solve: a ✗ from this sum on. */
export const MIN_UNDO_MS = 500;
export const MIN_AUF_MS = 400;
/** An OLL / PLL algorithm "fell apart": unmatched, this many moves over its algorithm, and this long. */
export const BROKEN_EXTRA_MOVES = 6;
export const BROKEN_MIN_MS = 5000;
/** A longer break between two solves ends a streak. */
export const SITTING_GAP_MS = 30 * 60 * 1000;
/** A topic flagged more often than this in a row moves to the Session focus card. */
export const FOCUS_AFTER = 3;
/** Solves looked back through for a streak. */
export const STREAK_LOOKBACK = 10;
/** Least difference a stage total must show to count as fast / slow, per group. */
export const STAGE_FLOOR_MS: Record<string, number> = { cross: 250, f2l: 600, oll: 250, pll: 250 };
/** Least extra turning for a "slow turning" item (only F2L has one). */
export const TURN_FLOOR_MS: Record<string, number> = { f2l: 800 };
/** STAGE_FLOOR_MS for any other group. */
export const DEFAULT_FLOOR_MS = 300;
/** Extra moves from which a slow-turning item says "n more moves". */
export const MOVES_NOTICE: Record<string, number> = { cross: 3, f2l: 4, oll: 3, pll: 3 };
/** The Solve page's axis: this many times the usual solve time. */
export const AXIS_FACTOR = 1.25;
/** A pair placement counts as settled after a pause this long; a lasting break needs one inside it. */
export const SETTLE_MS = 400;
/** …or after this many more moves with the pieces still there. */
export const DWELL_MOVES = 4;
/** A pair restored within this many moves was only passing through a trigger. */
export const BREAK_GRACE_MOVES = 3;
/** A break this long counts even without a pause. */
export const BREAK_LONG_MOVES = 6;
/** A top-layer X … X' in the cross / F2L is an undo only below this closing gap (else it is searching: waiting). */
export const TOP_MISTURN_MS = 250;
/** Σ pair-mistake ms for a ✗. */
export const MIN_PAIR_MS = 500;
/** Σ algorithm-mistake ms (not broken) for a ✗. */
export const MIN_ALG_MS = 500;
/** A stage toned slow gets its own ✗ when the shown items of that group explain less than this share of its delta. */
export const STAGE_EXPLAINED_SHARE = 0.5;

export type IdleCategory =
  | "other" // after the last move, and moves outside any unit
  | "cross_pause"
  | "f2l_between"
  | "f2l_inside"
  | "oll_recog"
  | "pll_recog"
  | "auf" // the waiting parts of the AUF gaps (before OLL / PLL, the final AUF)
  | "ll_inside"
  | "step_look" // methods other than CFOP
  | "step_inside"
  | "rotation"; // gyroscope solves only: the time y regrips of the cross / F2L took between moves (insights/rotations.ts)

/** Every solve's categories ("rotation" only exists with rotation data: SolveFacts.rotation). */
export const IDLE_CATEGORIES: readonly IdleCategory[] = ["other", "cross_pause", "f2l_between", "f2l_inside", "oll_recog", "pll_recog", "auf", "ll_inside", "step_look", "step_inside"];
/** The pause categories a regrip's waiting is taken from (the cross and F2L). */
export const ROTATION_FROM: readonly IdleCategory[] = ["cross_pause", "f2l_between", "f2l_inside"];
/** A solve's idle ms by category; "rotation" only with rotation data. */
export type IdleBudget = Record<Exclude<IdleCategory, "rotation">, number> & { rotation?: number };
/** Rotation waits over the usual: a ✗ from this much on (as MIN_LOSS_MS). */
export const MIN_ROTATION_MS = 500;

/** F2L slots, canonical (cross on D). */
export type Slot = "FR" | "FL" | "BL" | "BR";

export interface UnitFacts {
  /** "cross" | "f2l-1" … | "oll" | "pll" | a stage id (other methods). */
  id: string;
  group: string;
  /** Its boundary exists. */
  reached: boolean;
  /** RAW move index of its first move; null: no moves of its own (skip, pre-solved, not reached). */
  startMove: number | null;
  /** RAW move index of its last move. */
  endMove: number | null;
  rawMoves: number;
  /** Collapsed count (StageTiming.moveCount, summed over its stages). */
  moves: number;
  /** = lookMs + aufMs + pauseMs + turnMs + mistakeMs */
  totalMs: number;
  /** The raw gap before its first move. */
  gapMs: number;
  lookMs: number;
  pauseMs: number;
  turnMs: number;
  /** Time taken by mistakes, removed from the others. */
  mistakeMs: number;
  /** The waiting parts of this unit's AUF gaps (0 for the cross / F2L / other methods). */
  aufMs: number;
  /** OLL / PLL with a leading top-layer run (and PLL's final AUF, `post`): turns, span first turn → first algorithm move, cost (waits + fumble). */
  auf?: { turns: number; spanMs: number; costMs: number; post?: { turns: number; spanMs: number; costMs: number } };
  /** From solveCases; done: its moves matched one of the case's algorithms (setup: moves before it). */
  case?: { kind: string; name: string; slot?: string; subgroup?: string; done: boolean | null; setup?: number };
  /** OLL / PLL algorithm fell apart. */
  broken?: true;
  /** Contains a misslotted / twisted / broken pair (left out of the unit baselines). */
  pairMistake?: true;
  /** OLL / PLL: what the algorithm classifier found. */
  alg?: AlgIssue;
  /** An xcross (CFOP): on the cross, its last move also finished the first pair(s), whose moves it holds; on those pairs, done with the cross (no moves, no skip). Left out of the cross / F2L baselines. */
  xcross?: true;
}

export type AlgIssue =
  | { kind: "misrecognition"; did: string; was: string; atMove: number; cleanAt: number; finalCase?: string }
  | { kind: "execution"; alg: string; step: number; expected: string; played: string; atMove: number; finalCase?: string; restart?: true }
  | { kind: "twoLook"; did: string; cleanAt: number }
  | { kind: "unknown"; atMove: number };

export interface Mistake {
  kind: "undo" | "auf" | "broken" | "alg" | "misslot" | "twisted" | "pairBroken";
  unit: string;
  /** RAW indices, inclusive. */
  fromMove: number;
  toMove: number;
  fromMs: number;
  toMs: number;
  ms: number;
  /** Pair mistakes: the pair and the slot it went into (canonical). */
  pair?: Slot;
  slot?: Slot;
  /** A pair mistake left while another pair was completed. */
  parked?: true;
  /** Twisted: which piece is misoriented. */
  twist?: { corner: boolean; edge: boolean };
  /** An undo of top-layer turns only (a misturn: closing gap < TOP_MISTURN_MS). */
  top?: true;
  /** Pair mistakes: the raw move that put the pair in (fromMove differs when parked). */
  atMove?: number;
}

export interface SolveFacts {
  /** INSIGHTS_VERSION */
  v: number;
  /** The solve's id. */
  id: string;
  endedAt: number;
  timeMs: number;
  /** Which solves are comparable: "{method}|{stages done before the first move}|{cube|manual}". */
  population: string;
  isDNF: boolean;
  /** SolveRecord.planMs: the scramble's last move → the first turn. Absent: not known. */
  planMs?: number;
  units: UnitFacts[];
  /** Sums to timeMs. */
  budget: { turningMs: number; mistakesMs: number; idle: IdleBudget };
  /** By fromMs. */
  mistakes: Mistake[];
  /**
   * The solver's F2L pair efficiency (useSolverFacts), stored with the facts
   * once worked out (user feedback 5). `key`: pairEfficiencyKey — versioned,
   * and it names the F2L ranges, so a mismatch means it is stale. Optional:
   * an entry without it is computed again when shown.
   */
  pairs?: { key: string; list: PairEfficiency[] };
  /**
   * Gyroscope solves (rotations recorded, an orientation track): the y
   * regrips of the cross and F2L (insights/rotations.ts), budget.idle.rotation
   * their share of the gaps they were in. `by`: what each pause category gave
   * to it (its value + this = the pause as a solve without gyro counts it);
   * `fromTurning`: what turning gave (the rest). Per unit the split is as
   * without: a regrip stays inside Look / Pause / Turn. Absent: no rotation data.
   */
  rotation?: { by: Partial<Record<IdleCategory, number>>; fromTurning: number; list: RotationItem[] };
}

/** One y regrip of the cross / F2L. */
export interface RotationItem {
  /** The unit whose gap it ended in ("cross", "f2l-2"…). */
  unit: string;
  move: string;
  /** Left the grip before → the new grip reached (ms). */
  fromMs: number;
  toMs: number;
  /** The share of its gap it took (of budget.idle.rotation): between the move before it and the move after. */
  ms: number;
  /** Before the unit's first move (else between its moves). */
  before: boolean;
  /** The raw move after it. */
  atMove: number;
}

export interface Stat {
  median: number;
  /** Median absolute deviation, unscaled. */
  mad: number;
  n: number;
}

export const METRICS = ["totalMs", "lookMs", "aufMs", "pauseMs", "turnMs", "moves"] as const;
export type Metric = (typeof METRICS)[number];

export interface Baselines {
  population: string;
  /** Solves in the window. */
  n: number;
  /** timeMs */
  total: Stat;
  /** Fastest earlier solve of the population (all of them, not just the window); null: none. */
  bestTimeMs: number | null;
  units: Record<string, Record<Metric, Stat>>;
  groups: Record<string, Record<Metric, Stat> & { bestTotalMs: number | null }>;
  /** By IdleCategory. */
  idle: Record<string, Stat>;
  /** "oll:OLL 24", "pll:V" */
  cases: Record<string, { look: Stat; total: Stat }>;
  /** AUF cost per unit ("end": PLL's final AUF), over the window's solves that had one. */
  auf: Record<"oll" | "pll" | "end", Stat>;
}

export type DrillTarget =
  /** f2l: `slot` — that pair from the unit's start; `slots` — those pairs from there (the pair choice); neither — F2L from the cross. */
  | { type: "trainer"; trainer: "cross" | "f2l" | "oll" | "pll"; stage: string; caseName?: string; slot?: Slot; slots?: Slot[]; redo?: true }
  | { type: "drill"; kind: string; name: string; subgroup?: string };

export interface VerdictItem {
  /** Topic id ("f2l_between", "stage:oll", "mistake:undo"…). */
  id: string;
  kind: "good" | "bad";
  /** Gained (good) or lost (bad) against the personal baseline; always > 0. */
  ms: number;
  confidence: "high" | "medium" | "low";
  title: string;
  evidence: string;
  /** Headline fragment. */
  phrase: string;
  unit?: string;
  replay?: { fromMs: number; toMs: number; fromMove: number; toMove: number };
  drill?: DrillTarget;
  /** How many solves in a row (this one included) the topic was a bad candidate; 1 = new. */
  streak: number;
  /** "row" = full row; "repeat" = shrunk to a streak line; "focus" = moved to the Session focus card. */
  show: "row" | "repeat" | "focus";
  /** Best of the window (good stage items). */
  best?: true;
}

export interface Verdict {
  state: "no-baseline" | "dnf" | "normal" | "good" | "mixed" | "bad" | "pb" | "broken";
  headline: string;
  /** "−0.70 vs your usual 15.10" */
  subline: string | null;
  /** timeMs − median */
  deltaMs: number | null;
  /** Baseline n < PROVISIONAL_BELOW. */
  provisional: boolean;
  /** ≤ 2 */
  good: VerdictItem[];
  /** ≤ 3 (≤ 1 on a PB); items shown on the focus card are not in it. */
  bad: VerdictItem[];
  moreGood: number;
  moreBad: number;
  /** Topic on the Session focus card (more than FOCUS_AFTER in a row), with its streak. */
  focus: { id: string; title: string; streak: number; ms: number; drill?: DrillTarget } | null;
}

/** "Open the analysis here": a verdict item, or a unit's scorecard row. */
export interface FocusTarget {
  itemId?: string;
  unit?: string;
}

/** Facts that need a solver (Tier 2). They only ever add a detail line or a table cell, never a verdict item. */
export interface SolverFacts {
  /** SOLVER_FACTS_VERSION */
  v: number;
  cross?: { optimal: number };
  xcross?: { length: number; slot: string };
  pairs?: { unit: string; chosen: number; cheapest: number; cheapestSlot: string; reference: number | null; backwards: number }[];
}

/** The timeline of one solve, laid out on a 0 … 1 axis. */
export interface TimelineModel {
  /** The right edge of the axis. */
  maxMs: number;
  fold: { unit: string; realMs: number; shownMs: number } | null;
  usualMs: number | null;
  /** sub "auf": a wait of an AUF (drawn dashed). itemId: the shown ✗ item the block belongs to. */
  blocks: { unit: string; group: string; kind: "turn" | "wait" | "mistake"; fromMs: number; toMs: number; x0: number; x1: number; itemId?: string; sub?: "auf" }[];
  /** showDelta: the delta is drawn (fast / slow, the groups a "normal" verdict names, a PB's muted slow ones); itemId: the shown stage:<group> ✗ item. skip: the group was a skip. */
  groups: {
    id: string;
    label: string;
    x0: number;
    x1: number;
    totalMs: number;
    deltaMs: number | null;
    tone: "neutral" | "fast" | "slow" | "broken";
    showDelta: boolean;
    itemId?: string;
    skip?: true;
  }[];
  ghost: { group: string; ms: number; x: number }[];
  pins: { n: number; itemId: string; x: number }[];
}
