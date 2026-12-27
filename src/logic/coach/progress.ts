/**
 * How far a practice block is, read from what the app saves anyway: solves,
 * trainer attempts, algorithm drills since the block was started. Nothing is
 * counted twice and nothing has to be ticked off. Only the first `target`
 * tries count, so more practice never makes a passed block fail.
 *
 * Pure.
 */

import type { TrainerAttempt } from "../../types/trainer";
import { flowPasses } from "../algDrill/flow";
import { evenLimit, judgeStops } from "../f2lDrills/stops";
import { alikeTries, lastTurnTries, partTries } from "../algDrill/tries";
import { keepsMark } from "../crossTraining/firstPair";
import { TURN_ALLOWANCE_MS } from "../insights/types";
import { stepOf } from "../lookahead/steps";
import { caseLocation } from "../solveCases";
import type { CoachRow, SolveMark, StoredBlock } from "./types";

/** What the plan trainer adds to an attempt (all optional, contract T → C). */
export type CoachAttempt = Pick<TrainerAttempt, "endedAt" | "type" | "face" | "slots" | "targetLength" | "timeMs" | "moveCount" | "isDNF"> &
  Partial<Pick<TrainerAttempt, "slot" | "caseName" | "moves" | "hintUsed" | "virtual" | "recognitionMs" | "retry" | "step" | "firstPair" | "pairStops" | "secondPair" | "flow" | "pllFlow">> & { trainMode?: "free" | "plan"; passed?: boolean; longestPauseMs?: number };

/** One algorithm drill try: ms, and whether it went wrong. */
export interface DrillTry {
  /** Its turns were hidden to the end. */
  memory?: boolean;
  ms: number;
  wrong: boolean;
}

export interface Evidence {
  attempts: readonly CoachAttempt[];
  /** Timed CFOP solves with when they ended; `row` null: not read yet. Any order. */
  solves: readonly { at: number; row: CoachRow | null }[];
  /** Tries of the block's drill case since it was started, oldest first. */
  drill?: (block: StoredBlock) => DrillTry[];
}

const gaps = (a: CoachAttempt) => (a.moves ?? []).slice(1).map((m, i) => m.relativeMs - a.moves![i].relativeMs);
/** The longest stop between two turns. */
export const longestPause = (a: CoachAttempt) => a.longestPauseMs ?? Math.max(0, ...gaps(a));

/** A try at all: not the same case once more (its way is known already). One given up is a try that did not pass, or giving up would flatter. */
export const isTry = (a: CoachAttempt) => !a.retry;
const set = (xs: readonly string[] | undefined) => [...(xs ?? [])].sort().join();
/**
 * An F2L try as a block opens it: these slots, the others solved. With the
 * others free there is more to look through and more room to turn, so its
 * times say nothing about the mark. All four slots: there are no others.
 */
export const isF2lTry = (a: CoachAttempt, slots: readonly string[]) => a.type === "f2l" && set(a.slots) === set(slots) && (a.slot !== "free" || slots.length === 4);

const longest = (xs: number[]) => (xs.length ? Math.max(...xs) : null);
/** Whether the try of this number (from 0) of an algorithm is one of the fast ones: a slow one first, then in turn. */
export const isFast = (spec: StoredBlock["spec"], i: number): boolean => spec.type !== "drill" || !spec.alternate || i % 2 === 1;

/**
 * The longest stop in the F2L, wherever it is. Counting only the waits before
 * the pairs paid for moving one: a wait of 1.0 s that became a stop of 1.0 s
 * inside the pair was "goal met" (docs/coach/13-session.md). `ms`: over the
 * turn allowance, as the row has a wait. Null: every pair was a skip.
 */
export function longestStop(r: Pick<CoachRow, "pairs">): { ms: number; pair: number; inside: boolean } | null {
  const stops = r.pairs.flatMap((p, k) => (p.moves > 0 ? [{ ms: p.look, pair: k + 1, inside: false }, { ms: Math.max(0, (p.stop ?? 0) - TURN_ALLOWANCE_MS), pair: k + 1, inside: true }] : []));
  return stops.length ? stops.reduce((a, b) => (b.ms > a.ms ? b : a)) : null;
}

/** What a mark looks at, ms (turns for f2l_turns); null: this solve cannot say (every pair or both last-layer steps were skips). */
const MARKED: Record<Exclude<SolveMark, "any">, (r: CoachRow) => number | null> = {
  time: (r) => r.ms,
  clean: (r) => r.parts.mistakes,
  // the first pair with turns of its own: after an xcross the next one
  first_pair: (r) => r.pairs.find((p) => p.moves > 0)?.look ?? null,
  f2l_flow: (r) => longest(r.pairs.filter((p) => p.moves > 0).map((p) => p.look)),
  f2l_stops: (r) => longestStop(r)?.ms ?? null,
  // pairs are where one knows the way: a stop there is none for looking. A row from before it was read cannot say.
  f2l_inside: (r) => longest(r.pairs.flatMap((p) => (p.moves > 0 && p.stop !== undefined ? [p.stop] : []))),
  f2l_turns: (r) => r.pairs.reduce((a, p) => a + p.moves, 0) || null,
  cross_flow: (r) => (r.cross.moves > 0 ? r.cross.pause : null),
  last_layer: (r) => longest([r.oll, r.pll].filter((x) => x.exec > 0).map((x) => x.look)),
};
export type SolveSpec = Extract<StoredBlock["spec"], { type: "solves" }>;
/**
 * One solve against a timer block's mark. The Solve page's focus set shows
 * exactly this (services/focusSet), so its dots and the plan's count agree.
 * `pass` null: it does not count, one more to do.
 */
export function solveTry(spec: SolveSpec, row: CoachRow | null): { value: number | null; pass: boolean | null } {
  if (spec.mark === "any") return { value: null, pass: true };
  if (!row) return { value: null, pass: false };
  const value = MARKED[spec.mark](row);
  return { value, pass: value === null ? null : value <= (spec.mark === "clean" || spec.mark === "f2l_inside" ? 0 : spec.maxMs) };
}

/** An attempt that is a try of what this block practises. */
function isAttemptOf(spec: StoredBlock["spec"], a: CoachAttempt): boolean {
  if (spec.type === "solves" || !isTry(a)) return false;
  // whole algorithms are saved with the algorithm (Evidence.drill), only a part of one is an attempt
  if (spec.type === "drill") return !!spec.parts && partTries([a], 0, caseLocation(spec.kind).group, spec.name).done > 0;
  if (spec.type === "turns") return a.type === "turns" && a.caseName === spec.sequence.join(" ");
  if (spec.type === "last-turn") return lastTurnTries([a], 0).done > 0;
  if (spec.type === "alike") return alikeTries([a], 0, spec.kind, spec.cases.length ? spec.cases : undefined).done > 0;
  if (spec.type === "lookahead") return a.type === "lookahead" && stepOf(a) === (spec.step ?? "beat");
  if (spec.type === "f2l-cases") return a.type === "f2l-case";
  if (spec.type === "ll-flow") return a.type === (spec.into ? "ll-flow-pll" : "ll-flow");
  // whatever colour it was held on: the case is the same
  if (spec.type === "recog" && a.type === "ll-see") return a.slot === spec.kind;
  if (a.face !== spec.bottom) return false;
  if (spec.type === "cross") return a.type === "cross" && a.targetLength === spec.level;
  if (spec.type === "cross-pair" || spec.type === "cross-pairs") return a.type === spec.type && a.targetLength === spec.level;
  if (spec.type === "cross-corner" || spec.type === "cross-edge") return a.type === spec.type && a.targetLength === spec.level;
  if (spec.type === "cross-along" || spec.type === "cross-bottom") return a.type === spec.type;
  if (spec.type === "recog") return a.type === spec.kind && !!a.virtual;
  // turns that cannot be read say nothing about stops: one more to do
  return isF2lTry(a, spec.slots) && (spec.mark !== "stops" || !!a.pairStops);
}

/** Every try of the block so far, oldest first: passed or not. */
export function triesOf(block: StoredBlock, ev: Evidence): boolean[] {
  if (block.startedAt === null) return [];
  const since = block.startedAt;
  const spec = block.spec;
  if (spec.type === "solves") {
    return ev.solves
      .filter((s) => s.at >= since)
      .sort((a, b) => a.at - b.at)
      .flatMap(({ row }) => solveTry(spec, row).pass ?? []);
  }
  const mine = (a: CoachAttempt) => a.endedAt >= since && isAttemptOf(spec, a);
  const good = (a: CoachAttempt): boolean => {
    if (a.hintUsed || a.isDNF) return false;
    // these drills have one judgement, their own
    if (spec.type === "lookahead" || spec.type === "f2l-cases" || spec.type === "drill" || spec.type === "alike" || spec.type === "last-turn" || spec.type === "turns" || spec.type === "cross-corner" || spec.type === "cross-edge" || spec.type === "cross-along" || spec.type === "cross-bottom") return a.passed === true;
    // not by the attempt's own `passed`: outside the block that goes by the trainer's pass mark, not by what the block says it asks for
    if (spec.type === "cross") return longestPause(a) <= spec.maxPauseMs && a.moveCount <= spec.maxMoves;
    if (spec.type === "cross-pair" || spec.type === "cross-pairs") return keepsMark({ ...a, longestPauseMs: longestPause(a) }, spec);
    if (spec.type === "ll-flow") {
      const t = spec.into ? a.pllFlow : a.flow;
      return !!t && flowPasses(t, spec.maxMs);
    }
    // the older trainer says nothing about which algorithm it was
    if (spec.type === "recog" && a.type === "ll-see" && !a.passed) return false;
    if (spec.type === "recog") return a.recognitionMs !== undefined && a.recognitionMs <= spec.maxMs;
    if (spec.mark === "stops") return !!a.pairStops && judgeStops(a.pairStops, { max: spec.max, even: spec.even ?? evenLimit(null) }) === "passed";
    return spec.mark === "time" ? a.timeMs <= spec.max : a.moveCount <= spec.max;
  };
  const tries = ev.attempts
    .filter(mine)
    .sort((a, b) => a.endedAt - b.endedAt)
    .map(good);
  // the parts come first, as in the drill (its own tries carry no date)
  return spec.type === "drill" ? [...tries, ...(ev.drill?.(block) ?? []).flatMap((t, i) => (isFast(spec, i) ? !t.wrong && (!spec.learn || !!t.memory) && (i < (spec.first ?? 0) || t.ms <= spec.maxMs) : []))] : tries;
}

/**
 * Each solve goes to one block only: of those open when it was done, the one
 * started last. Finished blocks take part, so that theirs don't count again.
 * A solve that cannot say anything about a block's mark (`counts`) stays with
 * the block but takes no place in it: one more to do.
 */
export function shareSolves<S extends { at: number }>(blocks: readonly StoredBlock[], solves: readonly S[], counts: (b: StoredBlock, s: S) => boolean = () => true): Map<string, S[]> {
  return share(blocks.filter((b) => b.spec.type === "solves"), solves, () => true, counts);
}
/** The same for a trainer's attempts: two weaknesses may be trained by one drill, and a try is one try. */
export const shareAttempts = (blocks: readonly StoredBlock[], attempts: readonly CoachAttempt[]): Map<string, CoachAttempt[]> =>
  new Map([...share(blocks, attempts.map((a) => ({ at: a.endedAt, a })), (b, { a }) => isAttemptOf(b.spec, a))].map(([id, xs]) => [id, xs.map((x) => x.a)]));

function share<S extends { at: number }>(blocks: readonly StoredBlock[], solves: readonly S[], isOf: (b: StoredBlock, s: S) => boolean, counts: (b: StoredBlock, s: S) => boolean = () => true): Map<string, S[]> {
  const mine = blocks.filter((b) => b.startedAt !== null).sort((a, b) => b.startedAt! - a.startedAt!);
  const out = new Map(mine.map((b) => [b.id, [] as S[]]));
  const room = new Map(mine.map((b) => [b.id, b.target]));
  for (const s of [...solves].sort((a, b) => a.at - b.at)) {
    const b = mine.find((x) => x.startedAt! <= s.at && room.get(x.id)! > 0 && isOf(x, s));
    if (!b) continue;
    out.get(b.id)!.push(s);
    if (counts(b, s)) room.set(b.id, room.get(b.id)! - 1);
  }
  return out;
}

export interface Count {
  done: number;
  passed: number;
}
export function countBlock(block: StoredBlock, ev: Evidence): Count {
  const tries = triesOf(block, ev).slice(0, block.target);
  return { done: tries.length, passed: tries.filter(Boolean).length };
}

export const isDone = (b: Pick<StoredBlock, "done" | "target">) => b.done >= b.target;
export const isPassed = (b: Pick<StoredBlock, "passed" | "need">) => b.passed >= b.need;
