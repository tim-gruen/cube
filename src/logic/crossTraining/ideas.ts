/**
 * How one could have SEEN the better way: one idea in it, said about the
 * edges of this very cross, and the position to look at while reading it.
 *
 * "R F D' in 3 moves" teaches one scramble. What comes back in the next one is
 * the kind of thing it does: an edge that lies wrong goes through the middle
 * layer; two edges on opposite sides come down together; edges are matched to
 * each other first and turned to their centres once. So the better way is
 * looked through for these, in turn order, and the sentence is written from
 * what its turns do, never from a rule that might not hold here.
 *
 * First come the two ideas that have an exercise (ideaDrill.ts), in its words,
 * where the cross needs one and the user's own way did without: no way as
 * short can be found then (docs/coach/17-cross-theory.md, 3).
 *
 * What the sentences say in general is counted over all 190 080 crosses in the
 * test beside this file:
 * - A turn of the bottom never puts a wrongly turned edge right, and neither
 *   does a half turn of a side (up from the bottom, or down from the top).
 * - Out of the middle layer exactly one of the two sides next to an edge puts it
 *   in the right way round.
 * - Turning the bottom never parts two edges beside each other that have changed
 *   places. (Opposite ones it takes home, with a half turn.)
 * - One turn brings one edge into the bottom layer at most, two opposite sides
 *   two, and neither gets in the way of the other.
 *
 * That these are the ideas worth teaching is a rule of thumb.
 *
 * Pure.
 */

import { type CrossState, B, D, EDGES, F, L, R, TOKENS, U, bottomOffset, faceOf, isHalf, isOpposite, turn } from "../crossCoach/crossModel";
import { capital, edgeSteps, listed } from "../crossCoach/steps";
import { type IdeaTurn, ideaText, ideaTurns } from "./ideaDrill";
import { DRILL_TEXT, type DrillIdea } from "./ideaText";
import { type SituationId, situationsOf } from "./situations";

export type IdeaKind = SituationId | "together";

export interface Idea {
  kind: IdeaKind;
  /** What to look for: enough to plan the same cross once more. */
  see: string;
  /** And what the better way does with it. */
  text: string;
  /** The edges it is about (CrossState order), and after how many moves of the way the position to look at comes. */
  edges: number[];
  at: number;
  /** One of the two ideas with an exercise. `missed`: needed here, and missing in the user's way. */
  drill?: DrillIdea;
  missed?: DrillIdea;
}

const inMiddle = (v: number) => v >> 1 >= 8;
const atTop = (v: number) => v >> 1 <= 3;
/** The side an edge on top is at. */
const TOP_SIDE = [R, F, L, B];

/** The bottom is turned for this edge: it waits elsewhere, and others are in to fit it to. Without them there is no place that moves. */
function bringsPlace(states: readonly CrossState[], moves: readonly number[], x: IdeaTurn): boolean {
  const through = states.slice(x.at, x.inAt + 2);
  const line = bottomOffset(states[x.inAt + 1], x.edge);
  return states[x.at][x.edge] === states[x.at + 1][x.edge] && moves.slice(x.at + 1, x.inAt).every((m) => faceOf(m) !== D) && EDGES.some((e) => e !== x.edge && through.every((s) => bottomOffset(s, e) !== null) && bottomOffset(states[x.inAt + 1], e) === line);
}

interface Leg {
  /** Index of the turn. */
  i: number;
  to: "top" | "middle" | "in" | "bottom";
}

/** What the turns do with one edge until it is in for good; turns of the bottom that only carry it along are left out. */
function journey(states: readonly CrossState[], moves: readonly number[], e: number, inAfter: number): Leg[] {
  const legs: Leg[] = [];
  for (let i = 0; i < inAfter; i++) {
    const [was, is] = [states[i][e], states[i + 1][e]];
    if (was === is || faceOf(moves[i]) === D) continue;
    legs.push({ i, to: i + 1 === inAfter ? "in" : inMiddle(is) ? "middle" : atTop(is) ? "top" : "bottom" });
  }
  return legs;
}

/** `moves` solve the cross `start`; `names`: the edges' colours ("white-red") and `sides`: those of the faces U R F D L B, all as the moves are lettered. `first`: the kind that costs this user moves; `own`: their turns, lettered alike. */
export function ideaOf(start: CrossState, moves: readonly number[], names: readonly string[], sides: readonly string[], first?: IdeaKind, own: readonly number[] = []): Idea | null {
  if (!moves.length) return null;
  const states = [start];
  for (const m of moves) states.push(turn(states.at(-1)!, m));
  const steps = edgeSteps(start, moves);
  /** After how many turns each edge is in for good. */
  const inAfter = EDGES.map((e) => {
    for (let i = moves.length; i > 0; i--) if (faceOf(moves[i - 1]) !== D && states[i][e] !== states[i - 1][e]) return i;
    return 0;
  });
  const t = (i: number) => TOKENS[moves[i]];
  const name = (e: number) => names[e];

  /** "R takes it into the middle layer, F puts it in." Null: too long a way to say in one sentence. */
  const told = (e: number): { text: string; at: number } | null => {
    const legs = journey(states, moves, e, inAfter[e]);
    if (!legs.length || legs.length > 3 || legs.some((l) => l.to === "bottom")) return null;
    const words = legs.map((l, k) => {
      if (l.to === "in") return `${t(l.i)} puts it in`;
      if (l.to === "middle") return `${t(l.i)} takes it into the middle layer`;
      const side = sides[TOP_SIDE[states[l.i + 1][e] >> 1]];
      return faceOf(moves[l.i]) === U ? `${t(l.i)} brings it over the ${side} side` : `${t(l.i)} takes it ${k ? "" : "up "}to the top`;
    });
    // The same turn that begins with it often helps another one: that is why it is this turn.
    const helped = EDGES.filter((x) => x !== e && legs.slice(0, -1).some((l) => inAfter[x] === l.i + 1));
    const also = helped.length ? ` ${capital(t(inAfter[helped[0]] - 1))} puts ${name(helped[0])} in as well.` : "";
    return { text: `${capital(words.join(", "))}.${also}`, at: legs[0].i };
  };

  const found: Partial<Record<IdeaKind, () => Idea | null>> = {
    "flipped-bottom": () => {
      for (const e of EDGES) {
        if (atTop(start[e]) || inMiddle(start[e]) || start[e] % 2 === 0) continue;
        const way = told(e);
        if (way) return { kind: "flipped-bottom", see: `${capital(name(e))} is at the bottom, but the wrong way round.`, text: `Half turns do not help it, the way is through the middle layer: ${way.text}`, edges: [e], at: 0 };
      }
      return null;
    },
    swapped: () => {
      for (const a of EDGES)
        for (const b of EDGES) {
          if (a >= b || b === a + 2 || bottomOffset(start, a) === null || bottomOffset(start, b) === null || start[a] >> 1 !== 4 + b || start[b] >> 1 !== 4 + a) continue;
          // The one that goes up first.
          const leaves = (e: number) => journey(states, moves, e, inAfter[e])[0]?.i ?? Infinity;
          const e = leaves(a) <= leaves(b) ? a : b;
          const way = told(e);
          if (way) return { kind: "swapped", see: `${capital(name(a))} and ${name(b)} are in each other's places.`, text: `No turn of the bottom puts that right, so ${name(e)} comes out first: ${way.text}`, edges: [a, b], at: 0 };
        }
      return null;
    },
    "flipped-top": () => {
      for (const e of EDGES) {
        if (!atTop(start[e]) || start[e] % 2 === 0) continue;
        const way = told(e);
        if (way) return { kind: "flipped-top", see: `${capital(name(e))} is on top, but the wrong way round.`, text: `A half turn would put it in wrong, the way is through the middle layer: ${way.text}`, edges: [e], at: 0 };
      }
      return null;
    },
    together: () => {
      const s = steps.find((x) => x.arrive.length === 2);
      if (!s) return null;
      const [i, j] = [s.to - 2, s.to - 1];
      if (i < 0 || !isOpposite(moves[i], moves[j]) || faceOf(moves[i]) % 3 === 0) return null;
      const [a, b] = [s.arrive.find((e) => inAfter[e] === i + 1)!, s.arrive.find((e) => inAfter[e] === j + 1)!];
      return { kind: "together", see: `${capital(name(a))} and ${name(b)} can go in together.`, text: `They are on opposite sides, which never get in each other's way: ${t(i)} puts one in, ${t(j)} the other.`, edges: [a, b], at: i };
    },
    along: () => {
      for (let i = 0; i < moves.length; i++) {
        const a = EDGES.find((e) => inAfter[e] === i + 1);
        if (a === undefined) continue;
        const b = EDGES.find((e) => {
          if (e === a || inAfter[e] <= i + 1 || inMiddle(states[i][e]) || !inMiddle(states[i + 1][e])) return false;
          return journey(states, moves, e, inAfter[e]).filter((l) => l.i > i).length === 1;
        });
        if (b === undefined) continue;
        return { kind: "along", see: `${DRILL_TEXT.along.label}.`, text: ideaText("along", { at: i, edge: a, inAt: i, with: b }, moves.map((m) => TOKENS[m]), names), edges: [a, b], at: i, drill: "along" };
      }
      return null;
    },
    "bottom-turn": () => {
      for (let i = 0; i < moves.length; i++) {
        if (faceOf(moves[i]) !== D) continue;
        // They match each other, and this turn takes all of them home for good.
        const off = EDGES.filter((e) => inAfter[e] <= i && (bottomOffset(states[i], e) ?? 0) !== 0 && bottomOffset(states[i + 1], e) === 0);
        if (off.length >= 2 && !moves.slice(i + 1).some((m) => faceOf(m) === D))
          return { kind: "bottom-turn", see: `${capital(listed(off.map(name)))} match each other, only not their centres.`, text: `That is good enough: put the edges in as they match each other. One ${t(i)} then turns them all home.`, edges: off, at: i };
        const e = EDGES.find((x) => inAfter[x] === i + 2);
        const others = EDGES.filter((x) => x !== e && inAfter[x] <= i);
        if (e === undefined || !others.length || isHalf(moves[i])) continue;
        // Without this turn the same turn of the side would put it in, but not beside the others as they belong.
        const without = turn(states[i], moves[i + 1]);
        const line = bottomOffset(states[i + 2], others[0]);
        if (bottomOffset(without, e) === null || bottomOffset(states[i + 2], e) !== line || bottomOffset(without, e) === bottomOffset(without, others[0])) continue;
        return { kind: "bottom-turn", see: `${DRILL_TEXT.bottom.label}.`, text: ideaText("bottom", { at: i, edge: e, inAt: i + 1 }, moves.map((m) => TOKENS[m]), names), edges: [e, others[0]], at: i, drill: "bottom" };
      }
      return null;
    },
  };
  const here = situationsOf(start);
  const missed = ([["along", "along"], ["bottom", "bottom-turn"]] as const).filter(([idea, kind]) => here.includes(kind) && !ideaTurns(start, own, idea).length);
  for (const [idea, kind] of [...missed].sort((a, b) => +(b[1] === first) - +(a[1] === first))) {
    if (first && first !== kind && here.includes(first as SituationId)) break;
    const x = ideaTurns(start, moves, idea).find((y) => idea === "along" || bringsPlace(states, moves, y));
    if (x) return { kind, see: `${DRILL_TEXT[idea].label}.`, text: ideaText(idea, x, moves.map((m) => TOKENS[m]), names), edges: [x.edge, ...(x.with === undefined ? [] : [x.with])], at: x.at, drill: idea, missed: idea };
  }
  const order: IdeaKind[] = ["flipped-bottom", "swapped", "flipped-top", "together", "along", "bottom-turn"];
  for (const kind of [...(first ? [first] : []), ...order]) {
    if (kind !== "together" && kind !== "along" && kind !== "bottom-turn" && !here.includes(kind)) continue;
    const idea = found[kind]!();
    if (idea) return idea;
  }
  return null;
}
