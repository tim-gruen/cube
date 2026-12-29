/**
 * The coach's vocabulary: one solve boiled down to a row, the parts a solve
 * is split into, and the practice block other pages read
 * (docs/coach/00-roadmap.md, contract C → T, X).
 *
 * Pure types and constants.
 */

import type { AlgSlip, Slot } from "../insights/types";
import type { Level } from "../insights/levels";
import type { TrainerType } from "../../types/trainer";
import type { Step } from "../lookahead/steps";
import type { TurnTrace } from "../turnSpeed";
import type { PracticeRef } from "../practice/howTo";

/** Bump when rowOf changes: the stored rows are dropped and read again. */
export const ROW_VERSION = 7;

/** The parts of a solve. A partition: for every row they add up to its time. */
export const PARTS = ["cross", "f2l_wait", "f2l_turn", "oll_recog", "oll_exec", "pll_recog", "pll_exec", "auf", "mistakes", "stop"] as const;
export type PartId = (typeof PARTS)[number];
export type PartTimes = Record<PartId, number>;

export const PART_LABEL: Record<PartId, string> = {
  cross: "Cross",
  f2l_wait: "Waiting in F2L",
  f2l_turn: "Turning in F2L",
  oll_recog: "Seeing the OLL",
  oll_exec: "Turning the OLL",
  pll_recog: "Seeing the PLL",
  pll_exec: "Turning the PLL",
  auf: "Waiting at the AUF",
  mistakes: "Mistakes",
  stop: "Stopping the timer",
};
/** In the middle of a sentence. */
export const PART_PHRASE: Record<PartId, string> = {
  cross: "the cross",
  f2l_wait: "waiting in F2L",
  f2l_turn: "turning in F2L",
  oll_recog: "seeing the OLL",
  oll_exec: "turning the OLL",
  pll_recog: "seeing the PLL",
  pll_exec: "turning the PLL",
  auf: "waiting at the AUF",
  mistakes: "mistakes",
  stop: "stopping the timer",
};

export interface PairRow {
  /** By its colours: as at the start of an F2L (green in front with white down). */
  slot: Slot | null;
  /** As the cube was held while it went in; null: not known. Never one count with `slot` (rows.ts slotNames). */
  held: Slot | null;
  /** "f2l:F2L 5", "af2l:…"; null: a skip or no standard case. */
  case: string | null;
  look: number;
  pause: number;
  turn: number;
  moves: number;
  /** The longest stop between two turns of this pair, ms; 0: none. Absent: a row from before it was read. */
  stop?: number;
  /** A fair sample: it has moves of its own, no mistake in it, no xcross. */
  ok: boolean;
}

export interface LastLayerRow {
  /** "OLL 27", "T"; null: a skip or not known. */
  case: string | null;
  look: number;
  /** Turning and pauses inside, without the AUF waits. */
  exec: number;
  /** No skip, not broken, no mistake in it. */
  ok: boolean;
  /** Done with one algorithm of the case, or with two one after the other; absent: some other way. */
  steps?: 1 | 2;
}

/** One mistake, by what it was (insights/mistakes). */
export interface Slip {
  /** A turn taken back; a pair in the wrong slot, the wrong way round, out again; an algorithm broken; the top turned back and forth. */
  kind: "undo" | "slot" | "twist" | "out" | "alg" | "auf";
  stage: "cross" | "f2l" | "oll" | "pll";
  ms: number;
  /** An undo within the first turns of a pair. */
  atStart?: true;
  /** OLL, PLL: the case it was, and the one whose algorithm was done instead. */
  case?: string;
  did?: string;
  /** OLL, PLL: the turn of its algorithm it went wrong at. */
  at?: AlgSlip;
}

/** One solve as the coach sees it: a few hundred bytes, so a long history stays light. */
export interface CoachRow {
  id: string;
  /** Epoch ms. */
  at: number;
  ms: number;
  /** SolveFacts.population. */
  pop: string;
  parts: PartTimes;
  /** The cross colour's face (what goes down). */
  face: string | null;
  /** `from`: where its four edges began (crossCoach/crossModel crossKey, cross at the bottom), so that the shortest way can be looked up. Absent: no scramble. */
  cross: { moves: number; pause: number; ok: boolean; from?: number };
  /** In the order they were solved. */
  pairs: PairRow[];
  oll: LastLayerRow;
  pll: LastLayerRow;
  /** Mistake ms by kind, and by the stage they were in (for drawing). */
  wrong: { undo: number; pair: number; alg: number; auf: number };
  wrongIn: { cross: number; f2l: number; oll: number; pll: number };
  /** Each of them, for finding out what they have in common (practice/mistakes). */
  slips: Slip[];
  /** Of parts.auf: the wait before the last turn of the solve. */
  lastAuf: number;
  /** Gyroscope solves: ms and number of y regrips in cross and F2L; null: not recorded. */
  rotation: { ms: number; n: number } | null;
  /** Its turns after the cross, for asking how one short sequence went (turnSpeed paceIn). Absent: how the cube was held was not recorded. */
  turns?: TurnTrace;
  /** SolveRecord.planMs. */
  planMs: number | null;
}

/** What a block trains. Stable: the history and the ladder follow it. */
export type SkillId =
  | "cross"
  | "first-pair"
  /** The steps before the first pair: the cross, and knowing where one corner is afterwards; then a corner and its edge. */
  | "first-corner"
  | "first-edge"
  /** The cross and two pairs: finding the second while the first goes in. */
  | "two-pairs"
  | "lookahead"
  | `slots:${string}`
  /** F2L cases without a good solution, mixed, back over the days (logic/f2lDrills/schedule). */
  | "f2l-cases"
  | `drill:${string}`
  /** An algorithm that goes wrong: at any speed, only without a mistake. */
  | `fix:${string}`
  /** One algorithm for a case that took two so far, from memory: "learn:oll:OLL 44". */
  | `learn:${string}`
  | "recog:oll"
  | "recog:pll"
  /** The last pair and the OLL in one go: seeing the OLL while the pair goes in. */
  | "ll-flow"
  /** The same from the OLL into the PLL. */
  | "ll-flow:pll"
  /** Cases taken for one another, mixed: "alike:pll:Ja+Jb"; without names the ones the drill finds. */
  | `alike:${string}`
  /** Any PLL with the U turn after it. */
  | "last-turn"
  /** A few turns again and again: "turns:R U' R'". */
  | `turns:${string}`
  | "clean"
  /** Normal solves, or ("solves:first_pair") timed ones that try what was drilled just before. */
  | "solves"
  | `solves:${string}`;

/** One algorithm (known or to be learned), the last turn, a few turns in a row: worth five minutes, never the day (coach/plan). */
export const isSmall = (skill: SkillId) => /^(drill|learn|fix|turns):/.test(skill) || skill === "last-turn";
/** The timed or normal solves after a drill: not a skill of their own. */
export const isSolves = (skill: SkillId) => skill === "solves" || skill.startsWith("solves:");

/** What each solve of a timer block must show to pass (progress.ts `solveTry`). */
/** `f2l_flow`: only waits before a pair, in plans from before 27 December 2026; `f2l_stops` counts one inside a pair as well. */
export type SolveMark = "any" | "first_pair" | "f2l_flow" | "f2l_stops" | "f2l_inside" | "f2l_turns" | "cross_flow" | "last_layer" | "clean" | "time";

/** How a block opens and what counts. Plain data: it is stored. */
export type BlockSpec =
  /** `level`: the shortest cross has this many moves. */
  | { type: "cross"; level: number; bottom: string; maxPauseMs: number; maxMoves: number }
  /** Cross + first pair: the cross without a stop, and the pair begun within `maxWaitMs` of it. */
  | { type: "cross-pair"; level: number; bottom: string; maxPauseMs: number; maxWaitMs: number }
  /** The same with a second pair, begun within `maxSecondWaitMs` of the first. */
  | { type: "cross-pairs"; level: number; bottom: string; maxPauseMs: number; maxWaitMs: number; maxSecondWaitMs: number }
  /** The cross, and saying where the followed piece is (logic/crossTraining/follow). */
  | { type: "cross-corner"; level: number; bottom: string }
  | { type: "cross-edge"; level: number; bottom: string }
  /** Crosses that need one idea (logic/crossTraining/ideaDrill): the drill keeps its own steps, of 6 turns and then of 7 too, and judges. */
  | { type: "cross-along"; level: number; bottom: string }
  | { type: "cross-bottom"; level: number; bottom: string }
  /** Pairs into these slots; `max` ms, or moves. "stops": the longest stop inside a pair, and `even`, the usual time between two turns (logic/f2lDrills/stops). */
  | { type: "f2l"; slots: Slot[]; bottom: string; mark: "time" | "moves" | "stops"; max: number; even?: number }
  /** Single pairs, asked without the way: right in the fewest turns, without help. */
  | { type: "f2l-cases"; bottom: string }
  /** Whole F2Ls: the drill keeps the pace and judges (logic/lookahead). `step` absent: to the beat. */
  | { type: "lookahead"; step?: Step }
  | { type: "recog"; kind: "oll" | "pll"; bottom: string; maxMs: number }
  /** From the last pair into the OLL (`into`: from the OLL into the PLL) no stop over `maxMs` (a gap between two turns, not a look). */
  | { type: "ll-flow"; maxMs: number; into?: "pll" }
  /** `parts`: begins with the turns it goes wrong at, and those tries count as well. `alternate`: one slowly, one fast, and only the fast ones are counted. `first`: so many tries (slow ones too) only had to be right, they set the mark. `learn`: only tries from memory pass (lessons.ts). */
  | { type: "drill"; kind: "oll" | "pll" | "f2l"; name: string; maxMs: number; parts?: true; alternate?: true; first?: number; learn?: "new" | "again" }
  /** `cases` empty: the ones the drill finds in the user's solves. */
  | { type: "alike"; kind: "oll" | "pll"; cases: string[] }
  | { type: "last-turn" }
  /** As held: slowly, faster, inside an algorithm (logic/turning/judge). */
  | { type: "turns"; sequence: string[] }
  | { type: "solves"; mark: SolveMark; maxMs: number };

export interface StoredBlock {
  id: string;
  skill: SkillId;
  /** The part of the solve it is meant to shorten. */
  part: PartId | null;
  title: string;
  why: string;
  /** Why this today, where that is not just the weakness: said before `why`. */
  intro?: string;
  /** How to practise it (practice/howTo). Absent: a plan from before there was one; refOf(skill) then. */
  how?: PracticeRef;
  goal: string;
  target: number;
  /** Passes needed for the block to count as passed. */
  need: number;
  minutes: number;
  spec: BlockSpec;
  /** Epoch ms; null: not started. */
  startedAt: number | null;
  /** Drill blocks: attempts each algorithm of the case had at the start. */
  base?: Record<string, number>;
  /** Made one step easier or harder in the middle (coach/session). `done`, `passed`: the tries under the mark before; `said`: the sentence. */
  changed?: { at: number; done: number; passed: number; harder: boolean; said: string };
  /** Five tries to see whether it still works without practice (coach/kept). */
  test?: true;
  /** Its first tries (up to FIRST_TRIES): what was there before today's practice, kept apart from what today added. */
  first?: { done: number; passed: number };
  /** When the count last moved (epoch ms): a block being practised goes on past the end of the day. */
  lastAt?: number;
  /** The last count (kept when the plan is over: the history reads it). */
  done: number;
  passed: number;
}

/** Today's practice as one session. Absent: its blocks were started one by one. (Older ones may hold `asked`, `answer` and `guess`: questions that are no longer asked.) */
export interface StoredSession {
  /** Epoch ms. */
  startedAt: number;
  /** All done, or stopped by the user. */
  endedAt?: number;
  /** The block whose turn it is while a drill and its solves alternate. */
  on?: string;
  /** The day's subject was shown in the user's own solves, or what got better was said: not again for a week. */
  lesson?: SkillId;
}

export interface StoredPlan {
  /** "2026-12-26": the practice day (it ends at 4 in the morning). */
  day: string;
  minutes: PlanMinutes;
  level: Level;
  /** Only blocks the user started from a piece of advice: the day's own plan is still to be made. */
  own?: true;
  /** The Solve page has offered the session: once a day is enough. */
  offered?: true;
  /** When its practice was left ("Stop") and gone on with, epoch ms; without `to`: it still is. Solves of that time are the user's own and count for no block. */
  away?: { from: number; to?: number }[];
  session?: StoredSession;
  blocks: StoredBlock[];
}
export const PLAN_MINUTES = [15, 30, 45] as const;
export type PlanMinutes = (typeof PLAN_MINUTES)[number];

/** The contract with the timer and the trainers. */
export interface PracticeBlock {
  id: string;
  /** The step trainer it is practised in, if it is one. */
  trainer?: TrainerType;
  title: string;
  /** What the coach calls the exercise (logic/coach/names). */
  name: string;
  why: string;
  /** What is counted, and the pass mark in words. */
  goal: string;
  target: number;
  done: number;
  passed: number;
  /** The exercise was just made easier or harder: said until the next try. */
  note?: string;
  open: () => void;
}
/** Slow on purpose: there is no time to show, and they count for nothing else. */
export const isSlowSet = (b: Pick<StoredBlock, "spec" | "title">) => b.spec.type === "solves" && b.spec.mark === "f2l_inside" && / slow solves$/.test(b.title);
