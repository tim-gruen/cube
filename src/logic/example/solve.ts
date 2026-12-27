/**
 * "Here is how I would have solved this scramble": a whole CFOP solve the way
 * a very good human does it, not the shortest one. The cross comes from the
 * cross coach; which cross, and the order of the pairs, are chosen together,
 * for what a solver feels:
 *
 *   ease       the finger model of crossCoach/effort, rotations included
 *   turns      each a little, besides
 *   sight      while a pair goes in the eyes look for the next: its pieces
 *              should lie where they show, and not be thrown about meanwhile
 *   surprise   a pair with a piece stuck in another slot has no algorithm
 *
 * A beam search over crosses and orders: BEAM of the easiest so far go on. So
 * few on purpose: with many, the pairs fall into place through luck nobody
 * could have seen coming (22 turns an F2L); a person sees this pair and the next.
 * That a pair sets up or keeps the next one is not a rule of its own: it shows
 * in the ease of the one after it.
 *
 * The last layer: the solver's own algorithms, nothing is chosen by it before.
 * The weights are rules of thumb, checked against published numbers of fast
 * solves in solve.test.ts (docs/coach/12-example-solves.md).
 *
 * Pure, and heavy enough for a worker (services/exampleSolve).
 */

import { FRAMES, type Frame, type State, applyMoves, checks, view } from "@wodzik/cubecore/core";
import { recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { colourName } from "../crossCoach/steps";
import { withAuf } from "../f2lPatterns/good";
import { SLOT_WORDS } from "../f2lPatterns/held";
import { cornerSlot, edgeSlot, onTop, pairAt } from "../f2lPatterns/where";
import type { PairSlot } from "../lookahead/turns";
import { type Option, optionsAt } from "./choice";
import { type Pairs, hidden, openPairs, turnPair } from "./pieces";
import type { CrossWay, ExampleSolve, ExampleStep, LastLayerAlgs } from "./types";
import { type Way, faceTokens, waysFor } from "./ways";

const BEAM = 3;
const TURN = 0.3;
/** Out of sight when it is its turn: up to two pieces. */
const HIDDEN = 1.5;
/** Each turn of a side that moves the next pair's pieces while they are being followed. */
const MOVED = 0.15;
const STUCK = 2;

interface Taken {
  slot: PairSlot;
  way: Way;
  before: State;
}
interface Node {
  cross: CrossWay;
  v: State;
  pairs: Pairs;
  cost: number;
  taken: Taken[];
}

const isTop = (m: number) => m < 3;

function expand(n: Node): Node[] {
  const out: Node[] = [];
  const last = n.taken.at(-1);
  for (const slot of Object.keys(n.pairs) as PairSlot[]) {
    let look = HIDDEN * hidden(n.pairs[slot]!);
    if (last) {
      let at = pairAt(last.before, slot)!;
      for (const m of last.way.moves) {
        const to = turnPair(at, m);
        if (!isTop(m) && (to.corner !== at.corner || to.edge !== at.edge)) look += MOVED;
        at = to;
      }
    }
    for (const way of waysFor(n.v, slot, n.pairs[slot]!)) {
      const v = applyMoves(n.v, way.tokens.join(" "));
      out.push({ cross: n.cross, v, pairs: openPairs(v), cost: n.cost + way.effort + TURN * way.tokens.length + (way.caseId ? 0 : STUCK) + look, taken: [...n.taken, { slot, way, before: n.v }] });
    }
  }
  return out;
}

/** The easiest order over all these crosses; null: none of them is a cross. */
function bestOrder(state: State, crosses: readonly CrossWay[]): Node | null {
  let beam = crosses.flatMap((cross): Node[] => {
    const v = applyMoves(view(state, FRAMES[cross.frameId]), cross.tokens.join(" "));
    return checks.crossSolved(v) ? [{ cross, v, pairs: openPairs(v), cost: cross.effort + TURN * cross.tokens.length, taken: [] }] : [];
  });
  const done: Node[] = [];
  while (beam.length) {
    const next: Node[] = [];
    for (const n of beam) (Object.keys(n.pairs).length ? next : done).push(...(Object.keys(n.pairs).length ? expand(n) : [n]));
    next.sort((a, b) => a.cost - b.cost);
    // the same position reached twice: the easier way there
    const seen = new Set<string>();
    beam = [];
    for (const n of next) {
      const key = `${n.cross.frameId}|${n.v.join()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (beam.push(n) >= BEAM) break;
    }
  }
  return done.sort((a, b) => a.cost - b.cost)[0] ?? null;
}

/** Only the pairs, from a cube with its cross done, held in this frame; null: no cross, or a pair without a way. */
export function pairsInOrder(state: State, frameId: number): { slot: PairSlot; tokens: string[] }[] | null {
  const best = bestOrder(state, [{ tokens: [], frameId, effort: 0, reasons: [] }]);
  return best && best.taken.map(({ slot, way }) => ({ slot, tokens: way.tokens }));
}

const AUFS = ["", "U", "U2", "U'"];
const count = (n: number) => `${n} ${n === 1 ? "turn" : "turns"}`;

/** Why this pair was next. The strongest that is true, from what the cube shows. */
export function pairReason(options: readonly Option[], slot: PairSlot, way: Way, before: State, after: State, previous: Option | null): string {
  const me = options.find((o) => o.slot === slot)!;
  const others = options.filter((o) => o.slot !== slot);
  const n = way.tokens.length;
  if (way.through) return `The ${SLOT_WORDS[way.through]} slot is still free. Open it once, and this pair takes ${count(n)}, not ${me.turns}.`;
  if (!others.length) return me.onTop ? "The last one, with both pieces on top." : "The last one: its pieces can only be on top or in this slot.";
  // a piece of another pair came up out of this slot, or by the way
  const freed = others.find((o) => {
    if (!o.stuck) return false;
    const [a, b] = [pairAt(before, o.slot)!, pairAt(after, o.slot)!];
    return (cornerSlot(a) === slot || edgeSlot(a) === slot) && onTop(b);
  });
  const up = freed ? ` It also brings up the piece of the ${SLOT_WORDS[freed.slot]} pair that was stuck there.` : "";
  if (previous && me.turns <= 5 && previous.turns - me.turns >= 3) return `The pair before it left this one ready: ${count(n)}.${up}`;
  if (me.joined) return `It is joined already: ${count(n)}.${up}`;
  if (up) return me.onTop ? `Both pieces are on top.${up}` : up.trim().replace("It also brings", "It brings");
  const least = Math.min(...others.map((o) => o.turns));
  if (me.onTop && n < least) return `Both pieces are on top, and no other pair is as short: ${count(n)}.`;
  const next = optionsAt(after).sort((a, b) => a.turns - b.turns)[0];
  if (next && next.turns <= 4) return `It leaves the ${SLOT_WORDS[next.slot]} pair ready: ${count(next.turns)}.`;
  const alone = !others.some((o) => o.onTop);
  if (me.onTop) return alone ? "The only pair with both pieces on top." : "Both pieces are on top, and it is easy to turn.";
  return n <= least ? `No other pair is shorter: ${count(n)}.` : "With this one first, all the others together are easier.";
}

/** `next`: the pair it goes on with. */
function crossReason(cross: CrossWay, next: Taken | undefined): string {
  const first = cross.reasons.find((r) => !/more moves?$/.test(r));
  const how = first ? `${first[0].toUpperCase()}${first.slice(1)}.` : "The easiest one to turn.";
  return next ? `${how} After it the ${SLOT_WORDS[next.slot]} pair takes ${count(next.way.tokens.length)}.` : how;
}

/** The algorithm with the turn of the top before it that does it here; null: it does not solve this case. */
export interface LastLayerWay {
  caseId: string;
  own: boolean;
  written: string;
  tokens: string[];
  v: State;
}
/** The solver's own algorithm for the OLL or PLL of this position, else the usual one; null: a skip, or no last layer. */
export function lastLayerWay(v: State, kind: "oll" | "pll", algs: LastLayerAlgs): LastLayerWay | null {
  const seen = kind === "oll" ? recognizeOll(v) : recognizePll(v);
  if (!seen) return null;
  const done = kind === "oll" ? checks.topOriented : checks.solvedUpToAuf;
  const alg = algs[kind][seen.id];
  const own = alg ? fits(v, alg, done) : null;
  const usual = algs.usual?.[kind][seen.id];
  const way = own ?? (usual ? fits(v, usual, done) : null) ?? fits(v, seen.alg, done);
  return way && { caseId: seen.id, own: own !== null, ...way };
}
function fits(v: State, alg: string, done: (s: State) => boolean): { written: string; tokens: string[]; v: State } | null {
  for (const auf of AUFS)
    try {
      const written = withAuf(auf, alg.replace(/[()]/g, " "));
      const tokens = faceTokens(written);
      const after = applyMoves(v, tokens.join(" "));
      if (checks.f2lSolved(after) && done(after)) return { written, tokens, v: after };
    } catch {
      return null;
    }
  return null;
}

export function solveExample(state: State, crosses: readonly CrossWay[], algs: LastLayerAlgs): ExampleSolve | null {
  const best = bestOrder(state, crosses);
  if (!best) return null;
  const frame: Frame = FRAMES[best.cross.frameId];
  const steps: ExampleStep[] = [];
  if (best.cross.tokens.length) steps.push({ kind: "cross", tokens: best.cross.tokens, written: best.cross.tokens.join(" "), reason: crossReason(best.cross, best.taken[0]) });
  let before: Option[] | null = null;
  best.taken.forEach(({ slot, way, before: v }, i) => {
    const options = optionsAt(v);
    const after = best.taken[i + 1]?.before ?? best.v;
    steps.push({
      kind: "pair",
      slot,
      colours: [colourName(frame.face[slot[0] as "F"]), colourName(frame.face[slot[1] as "R"])],
      ...(way.caseId && { caseId: way.caseId }),
      tokens: way.tokens,
      written: way.written,
      reason: pairReason(options, slot, way, v, after, before?.find((o) => o.slot === slot) ?? null),
    });
    before = options;
  });
  let v = best.v;
  for (const kind of ["oll", "pll"] as const) {
    const way = lastLayerWay(v, kind, algs);
    if (!way) continue;
    const name = kind === "pll" ? `the ${way.caseId} perm` : way.caseId;
    steps.push({ kind, caseId: way.caseId, tokens: way.tokens, written: way.written, reason: `${way.own ? "Your" : "The usual"} algorithm for ${name}.` });
    v = way.v;
  }
  if (!checks.isSolved(v))
    for (const u of AUFS.slice(1)) {
      const s = applyMoves(v, u);
      if (!checks.allSolved(s, [...checks.U_CORNERS, ...checks.U_EDGES])) continue;
      steps.push({ kind: "auf", tokens: [u], written: u, reason: "The last turn of the top." });
      break;
    }
  return { frameId: frame.id, steps };
}
