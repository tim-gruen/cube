/**
 * Where the user's own way and a better one part, said about what THEY did:
 * "Your first two turns were the same. Then you put white-red in alone; it
 * goes in together with white-green."
 *
 * The idea of a better way (ideas.ts) tells what is good about it. That need
 * not be what this user did otherwise. So this comes first, and only where
 *
 * - the two really begin alike or part at the first turn, turn for turn;
 * - what is named cost moves: after it the cross was further from done than the
 *   turns spent on it allow (the distance of every cross is known). Another way
 *   that is as short is no mistake;
 * - the better way does it otherwise. "White-green comes before it" also needs that
 *   no shortest way from there begins with the user's edge.
 *
 * Else null, and the idea stands. Every sentence is held against the turns of
 * both ways in the test beside this file.
 *
 * Pure.
 */

import { type CrossState, D, EDGES, TOKENS, bottomOffset, crossKey, faceOf, isCrossDone, sameCross, turn } from "../crossCoach/crossModel";
import { edgeSteps } from "../crossCoach/steps";
import { crossTable } from "./shortScramble";

export interface Parting {
  kind: "out" | "together" | "first" | "turns" | "bottom";
  /** What the user did, and what to look for: no turn is told in it. */
  see: string;
  /** What the better way does there, with its turns. "": it says enough itself. */
  text: string;
  /** Turns both begin with. */
  shared: number;
  edges: number[];
}

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const number = (n: number) => NUMBERS[n] ?? String(n);
const t = (m: number) => TOKENS[m];

/** Shortest ways looked at before giving up on "comes before it". */
const MOST_WAYS = 3000;

/** Whether some shortest way from `s` brings `edge` in with its first step. Too many to look through: true, then nothing is claimed. */
function mayBeginWith(s: CrossState, edge: number): boolean {
  const { distance } = crossTable();
  let seen = 0;
  const walk = (at: CrossState, way: number[]): boolean => {
    const left = distance[crossKey(at)];
    if (!left) return ++seen > MOST_WAYS || !!edgeSteps(s, way)[0]?.arrive.includes(edge);
    for (let m = 0; m < 18; m++) {
      const next = turn(at, m);
      if (distance[crossKey(next)] < left && walk(next, [...way, m])) return true;
    }
    return false;
  };
  return walk(s, []);
}

/** `own`: a finished cross, turns taken back left out; `better`: a shorter one. Both lettered alike; `names`: the edges' colours as for ideaOf. */
export function partingOf(start: CrossState, own: readonly number[], better: readonly number[], names: readonly string[]): Parting | null {
  const { distance } = crossTable();
  const pathOf = (from: CrossState, moves: readonly number[]) => moves.reduce<CrossState[]>((a, m) => [...a, turn(a.at(-1)!, m)], [from]);
  const [mine, theirs] = [pathOf(start, own), pathOf(start, better)];
  if (!isCrossDone(mine.at(-1)!) || !isCrossDone(theirs.at(-1)!) || own.length <= better.length) return null;

  // The same turns, two independent ones in either order.
  const alike = (n: number) => sameCross(mine[n], theirs[n]) && [...own.slice(0, n)].sort().join() === [...better.slice(0, n)].sort().join();
  let shared = better.length;
  while (!alike(shared)) shared--;
  if (shared === better.length) return null;

  const from = mine[shared];
  const [ownRest, rest] = [own.slice(shared), better.slice(shared)];
  const [at, there] = [mine.slice(shared), theirs.slice(shared)];
  /** Turns lost by the user after `n` turns from there. */
  const lost = (n: number) => n + distance[crossKey(at[n])] - distance[crossKey(from)];
  const [step] = edgeSteps(from, ownRest);
  const steps = edgeSteps(from, rest);
  const name = (e: number) => names[e];
  const say = (kind: Parting["kind"], edges: number[], did: string, instead: string, text: string): Parting => ({
    kind,
    see: shared ? `Your first ${shared === 1 ? "turn was" : `${number(shared)} turns were`} the same. Then you ${did}${instead}` : `You ${did}${instead}`,
    text,
    shared,
    edges,
  });
  /** Moved by another turn than one of the bottom. */
  const touches = (states: readonly CrossState[], moves: readonly number[], e: number) => moves.some((m, i) => faceOf(m) !== D && states[i][e] !== states[i + 1][e]);

  // Taken out for nothing.
  for (let i = 0; i < step.to; i++) {
    if (lost(i + 1) === lost(i) || faceOf(ownRest[i]) === D) continue;
    const e = EDGES.find((x) => at[i][x] !== at[i + 1][x] && bottomOffset(from, x) !== null && bottomOffset(at[i], x) !== null && bottomOffset(at[i + 1], x) === null);
    if (e !== undefined && !touches(there, rest, e)) return say("out", [e], `took ${name(e)} out of the bottom`, "; it can stay there.", "");
    break;
  }

  if (step.arrive.length === 1 && lost(step.to) > 0) {
    const [a] = step.arrive;
    const both = steps.find((s) => s.arrive.length === 2 && s.arrive.includes(a));
    if (both && !both.arrive.some((e) => step.already.includes(e))) {
      const [i, j] = [both.to - 2, both.to - 1];
      const b = both.arrive.find((e) => e !== a)!;
      return say("together", [a, b], `put ${name(a)} in alone`, `; it goes in together with ${name(b)}.`, `They are on opposite sides: ${t(rest[i])} puts one in, ${t(rest[j])} the other.`);
    }
    const first = steps[0];
    if (first.arrive.length === 1 && first.arrive[0] === a && first.to < step.to) {
      const way = rest.slice(0, first.to).map(t);
      const enough = first.to === 1 ? "one is enough." : `${number(first.to)} are enough.`;
      return say("turns", [a], `needed ${number(step.to)} turns for ${name(a)}`, `; ${enough}`, `${way.join(" ")} ${way.length === 1 ? "puts" : "put"} it in.`);
    }
    if (first.arrive.length === 1 && first.arrive[0] !== a && !step.already.includes(first.arrive[0]) && !mayBeginWith(from, a)) {
      const [b] = first.arrive;
      const i = first.to - 1;
      const inMiddle = (v: number) => v >> 1 >= 8;
      const next = rest.findIndex((m, k) => k > i && faceOf(m) !== D && there[k][a] !== there[k + 1][a]);
      const along = !inMiddle(there[i][a]) && inMiddle(there[i + 1][a]) && next > 0 && !touches(there.slice(next + 1), rest.slice(next + 1), a);
      return say("first", [b, a], `put ${name(a)} in${shared ? "" : " first"}`, `; here ${name(b)} comes before it.`, along ? `${t(rest[i])} puts ${name(b)} in and takes ${name(a)} into the middle layer, from where ${t(rest[next])} puts it in.` : "");
    }
  }

  const turnsOfBottom = (moves: readonly number[]) => moves.filter((m) => faceOf(m) === D).length;
  const [many, few] = [turnsOfBottom(ownRest), turnsOfBottom(rest)];
  if (many >= few + 2) {
    const last = few === 1 && faceOf(rest.at(-1)!) === D;
    const matched = last ? EDGES.filter((e) => bottomOffset(there[rest.length - 1], e) !== null) : [];
    return say("bottom", [], `turned the bottom ${many === 2 ? "twice" : `${number(many)} times`}`, `; ${few === 0 ? "it needs no turn." : few === 1 ? "once is enough." : `${few === 2 ? "twice" : `${number(few)} times`} is enough.`}`, matched.length === 4 ? `Match the edges to each other, not to their centres. One ${t(rest.at(-1)!)} at the end turns them all home.` : "");
  }
  return null;
}

