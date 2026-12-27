/**
 * The two ideas that most crosses of 6 and 7 turns need (docs/coach/17-cross-theory.md,
 * sections 2 and 3), read from turns and places alone:
 *
 * - "One in, one along": the turn that puts one edge in brings a wrong one to
 *   the middle layer, from where one turn puts it in.
 * - "Turn the bottom first": the place is brought to the edge, not only at the
 *   end of the cross.
 *
 * An edge is IN (at the bottom, the right way round, wherever the bottom
 * stands), READY (one turn of a side puts it in) or WRONG (it needs two). A
 * cross NEEDS an idea when every shortest way has it.
 *
 * The exercise has three steps: the edge named; not named; crosses of all
 * kinds and nothing said. A try passes with the shortest way, or with one turn
 * more when the idea is in it. Stops and time do not count.
 *
 * Pure.
 */

import { type CrossState, D, EDGES, TOKENS, bottomOffset, crossKey, faceOf, turn } from "../crossCoach/crossModel";
import { NOTICEABLE, Y_TURNS, type YTurn, afterRotation, effortOf } from "../crossCoach/effort";
import { capital, listed } from "../crossCoach/steps";
import { crossTable } from "./shortScramble";
import type { DrillHelp, DrillIdea } from "./ideaText";

/** Side turns an edge needs: 0 in, 1 ready, 2 wrong. */
export function sideTurns(v: number): 0 | 1 | 2 {
  const place = v >> 1;
  if (place >= 8) return 1;
  return v % 2 ? 2 : place >= 4 ? 0 : 1;
}
export const wrongEdges = (s: CrossState): number[] => EDGES.filter((e) => sideTurns(s[e]) === 2);

/** The edge a turn puts in; undefined: none. */
const putIn = (from: CrossState, to: CrossState) => EDGES.find((e) => sideTurns(from[e]) > 0 && sideTurns(to[e]) === 0);

/** Where a way uses the idea. */
export interface IdeaTurn {
  /** Index of the turn: the one that does two jobs, or the one of the bottom. */
  at: number;
  /** The edge that goes in with it (along), or with the next turn that puts one in (bottom), and the index of that turn. */
  edge: number;
  inAt: number;
  /** along: the edge that comes with it. */
  with?: number;
}

const statesOf = (start: CrossState, moves: readonly number[]) => {
  const states = [start];
  for (const m of moves) states.push(turn(states.at(-1)!, m));
  return states;
};

export function ideaTurns(start: CrossState, moves: readonly number[], idea: DrillIdea): IdeaTurn[] {
  const s = statesOf(start, moves);
  const goesIn = moves.map((_, i) => putIn(s[i], s[i + 1]));
  return moves.flatMap((m, i): IdeaTurn[] => {
    if (idea === "along") {
      const [edge, along] = [goesIn[i], EDGES.find((e) => sideTurns(s[i][e]) === 2 && sideTurns(s[i + 1][e]) === 1)];
      return edge === undefined || along === undefined ? [] : [{ at: i, edge, inAt: i, with: along }];
    }
    if (faceOf(m) !== D || crossKey(s[i]) === crossKey(s[i + 1])) return [];
    const inAt = goesIn.findIndex((e, j) => j > i && e !== undefined);
    return inAt < 0 ? [] : [{ at: i, edge: goesIn[inAt]!, inAt }];
  });
}

/** Every shortest way (a cross of 6 has a few dozen at most). */
export function shortestWays(start: CrossState): number[][] {
  const { distance } = crossTable();
  const out: number[][] = [];
  const go = (at: CrossState, way: number[]) => {
    const left = distance[crossKey(at)];
    if (!left) return void out.push(way);
    for (let m = 0; m < 18; m++) {
      const next = turn(at, m);
      if (distance[crossKey(next)] < left) go(next, [...way, m]);
    }
  };
  go(start, []);
  return out;
}

/** Whether every shortest way has the idea in it. */
export function needsIdea(start: CrossState, idea: DrillIdea): boolean {
  const { distance } = crossTable();
  const dead = new Set<number>();
  /** A shortest way without it from here. */
  const without = (at: CrossState): boolean => {
    const key = crossKey(at);
    const left = distance[key];
    if (!left) return true;
    if (dead.has(key)) return false;
    for (let m = 0; m < 18; m++) {
      const next = turn(at, m);
      if (distance[crossKey(next)] >= left) continue;
      if (idea === "along" ? ideaTurns(at, [m], idea).length : faceOf(m) === D && left > 1) continue;
      if (without(next)) return true;
    }
    dead.add(key);
    return false;
  };
  return !without(start);
}

// ─── the way to show ───

export interface IdeaWay {
  /** Lettered for `rotation` of the hold asked for (null: that hold). */
  moves: number[];
  rotation: YTurn | null;
  /** The same turns lettered for the hold asked for, and where the idea is in them. */
  plain: number[];
  turn: IdeaTurn;
}

/** What is said of the edge named in step 1 has to be true of the scramble itself, before any turn. */
function visible(start: CrossState, moves: readonly number[], t: IdeaTurn, idea: DrillIdea): boolean {
  if (idea === "along") return sideTurns(start[t.with!]) === 2;
  if (sideTurns(start[t.edge]) !== 1) return false;
  const s = statesOf(start, moves);
  if (s[t.inAt][t.edge] !== start[t.edge]) return false;
  const dropped = bottomOffset(turn(start, moves[t.inAt]), t.edge);
  // Something is in already, and stays: the edge would come in beside it where it does not belong.
  return EDGES.some((e) => sideTurns(start[e]) === 0 && s.slice(0, t.inAt + 1).every((x) => sideTurns(x[e]) === 0) && bottomOffset(start, e) !== dropped);
}

/** The easiest shortest way that has the idea in it, one where it is visible at once if there is one. Null: none has it. */
export function ideaWay(start: CrossState, idea: DrillIdea): (IdeaWay & { visible: boolean }) | null {
  let best: (IdeaWay & { visible: boolean; cost: number }) | null = null;
  for (const plain of shortestWays(start)) {
    const turns = ideaTurns(start, plain, idea);
    if (!turns.length) continue;
    const seen = turns.find((t) => visible(start, plain, t, idea));
    const held = effortOf(plain).effort;
    const turned = Y_TURNS.map((r) => ({ rotation: r, moves: afterRotation(plain, r) })).map((w) => ({ ...w, effort: effortOf(w.moves).effort }));
    const other = turned.reduce((a, b) => (b.effort < a.effort ? b : a));
    // Another front has to be worth it, as with the coach.
    const way = other.effort <= held - NOTICEABLE ? other : { rotation: null, moves: plain, effort: held };
    const cost = way.effort + (seen ? 0 : 1000);
    if (!best || cost < best.cost) best = { moves: way.moves, rotation: way.rotation, plain, turn: seen ?? turns[0], visible: !!seen, cost };
  }
  return best;
}

// ─── which cross comes ───

/** Of the crosses with nothing said, so many need the idea: whoever never uses it must not get through on the others. */
export const NEED_IT = 2 / 3;
const TRIES = 4000;

/** Steps 1 and 2: crosses of 6 that need this idea and, while one is found, not the other as well. Step 3: `length`, most of them needing it. */
export function drawDrill(idea: DrillIdea, help: DrillHelp, length: number, random: () => number = Math.random): CrossState {
  const pool = crossTable().byLength[length];
  const other: DrillIdea = idea === "along" ? "bottom" : "along";
  const need = help !== "none" || random() < NEED_IT;
  let kept: CrossState | null = null;
  for (let i = 0; i < TRIES; i++) {
    const s = pool[Math.floor(random() * pool.length)];
    if (help === "none") {
      if (needsIdea(s, idea) === need) return s;
      continue;
    }
    if (!needsIdea(s, idea) || needsIdea(s, other)) continue;
    if (help === "told") return s;
    kept ??= s;
    if (ideaWay(s, idea)!.visible) return s;
  }
  return kept ?? pool[Math.floor(random() * pool.length)];
}

// ─── words ───

const NUMBER = ["No edge lies", "One edge lies", "Two edges lie", "Three edges lie", "Four edges lie"];

/** That there is such a turn, not which. */
export const TASK: Record<DrillIdea, string> = { along: "One turn does two jobs. Find it before you start.", bottom: "Turn the bottom before you put an edge in. Find out when." };

/** Before the first turn. `names`: the edges' colours ("white-blue"), for the hold `way.plain` is lettered for. */
export function drillTask(start: CrossState, idea: DrillIdea, help: DrillHelp, names: readonly string[], way: IdeaWay & { visible: boolean }): string {
  if (help === "none") return "Plan all of it, to the last turn.";
  if (idea === "bottom") return help === "named" && way.visible ? `${capital(names[way.turn.edge])} is ready, but its place is not under it. Bring the place there first.` : TASK.bottom;
  if (help === "told" || !way.visible) return TASK.along;
  const [n, name] = [wrongEdges(start).length, names[way.turn.with!]];
  return `${n === 1 ? `Only ${name} lies wrong.` : `${NUMBER[n]} wrong, one is ${name}.`} Which turn puts another edge in and brings it along?`;
}

/** What the turn does, in one sentence. `token`: as lettered where it is shown. */
export function ideaText(idea: DrillIdea, t: IdeaTurn, tokens: readonly string[], names: readonly string[]): string {
  return idea === "along" ? `${tokens[t.at]} puts ${names[t.edge]} in and brings ${names[t.with!]} along.` : `${tokens[t.at]} brings the place for ${names[t.edge]}, then ${tokens[t.inAt]} puts it in.`;
}

/** What one turn of a way does, in a few words; empty where it is nothing to speak of. */
export function turnText(start: CrossState, moves: readonly number[], i: number, names: readonly string[]): string {
  const s = statesOf(start, moves);
  const token = TOKENS[moves[i]];
  const [along] = ideaTurns(s[i], [moves[i]], "along");
  if (along) return ideaText("along", along, [token], names);
  const edge = putIn(s[i], s[i + 1]);
  if (edge !== undefined) return `${token} puts ${names[edge]} in.`;
  if (faceOf(moves[i]) === D) {
    const next = moves.findIndex((_, j) => j > i && putIn(s[j], s[j + 1]) !== undefined);
    return next < 0 ? `${token} turns them all home.` : `${token} brings the place for ${names[putIn(s[next], s[next + 1])!]}.`;
  }
  const ready = EDGES.filter((e) => sideTurns(s[i][e]) === 2 && sideTurns(s[i + 1][e]) === 1);
  return ready.length ? `${token} brings ${listed(ready.map((e) => names[e]))} to the middle.` : "";
}
