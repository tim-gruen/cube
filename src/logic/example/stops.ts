/**
 * The moments of a solve worth stopping at with a coach: one position, what
 * the solver did there, and what was there to be seen or done.
 *
 *   choice  a clearly easier pair was passed over (choice.ts)
 *   way     the pair took clearly more turns than a good way (f2lPatterns/good)
 *   wait    a long stop before a pair. The position is the one BEFORE the turns
 *           that came just before it: that is when to look for its pieces
 *   cross-stop  the longest stop inside the cross, and the edge that came next
 *   cross       it took more turns than a good one: how to see that one
 *   before-oll  the last pair before a long look at the OLL: when to look
 *   oll, pll    a long look, and what tells the case from this side
 *   last        a wait before the last U turn, and the sticker that told it
 *
 * Each has to be worth something by itself (the FROM_ limits). `ms` is about
 * what it cost and only ranks them: a turn counted as TURN_MS, a wait as what
 * it was over a normal one. So the first is the one that mattered most.
 *
 * Said as the cube was held then, where the gyroscope knows it. Pure.
 */

import { type Face, FRAMES, type Frame, type Mask, type MaskRule, type State, applyMoves, buildMask, checks, view } from "@wodzik/cubecore/core";
import { clearlyBetter, goodSolution } from "../f2lPatterns/good";
import { SLOT_WORDS, heldSlot, heldTokens } from "../f2lPatterns/held";
import { FREE_BEAT_MS, type RawF2l, read } from "../f2lPatterns/rows";
import { onTop, pairAt } from "../f2lPatterns/where";
import { focusMask } from "../stepFocus";
import { heldLetter } from "../insights/held";
import { type PairSlot, type TimedMove, gapAfter, gapBefore, rotatedIn, searching, turnsOf } from "../lookahead/turns";
import { choiceOf } from "./choice";
import { pieceJourney, crossIdea, crossStopAt } from "./crossStops";
import { lastTurnOf, tellsIt } from "./lastStops";
import { hidden, openPairs } from "./pieces";
import { lastLayerWay } from "./solve";
import type { SolutionStep } from "../crossCoach/types";
import type { CrossWay, LastLayerAlgs } from "./types";
import type { StopKind, Wanted } from "./wanted";

export type { StopKind, Wanted, Weakness } from "./wanted";
export { wantedFor } from "./wanted";
/** Turns to be stepped through from a position. */
export interface Line {
  /** "Front right, as you did it". */
  label: string;
  /** As it is turned, letters of the stop's frame. */
  tokens: string[];
  /** The pair to watch, as held in the stop's frame; null: the cross or the last layer, by the stop's kind. */
  watch: PairSlot | null;
  /** Of the cross only these edges: the sides they belong to, as held. */
  edges?: Face[];
  /** Its parts, by name. */
  steps?: SolutionStep[];
}
export interface Stop {
  kind: StopKind;
  /** The pair in the order, 1 … 4; 0: the cross; 5: OLL, 6: PLL, 7: the last turn. */
  n: number;
  /** About what it cost. */
  ms: number;
  /** What happened, in one sentence, and what was there. */
  title: string;
  text: string;
  /** What to look for, one thing a line. */
  see?: string[];
  /** How the cube is held for both lines (FRAMES), and the cube's own state before them. */
  frameId: number;
  state: State;
  /** What to do instead, or what to watch. */
  show: Line;
  own: Line | null;
}

const TURN_MS = 180;
const FROM_WAIT_MS = 900;
const NORMAL_WAIT_MS = 400;
const FROM_LOOK_MS = 1100;
const NORMAL_LOOK_MS = 600;
const FROM_CROSS = 2;
const FROM_CROSS_STOP_MS = 700;
/** A gap inside the cross that is still turning (insights/gapTargets). */
const NORMAL_CROSS_STOP_MS = 400;
const FROM_LAST_MS = 700;
const NORMAL_LAST_MS = 300;
/** Of the day's subject smaller ones are shown too: this much of the limit. */
const KEEN = 0.7;

/** An insert, or hardly more. */
const READY = 4;

const ROTATION = /[xyz]/;
/** The pair, by its colours, that lies in view best; null: none does. */
function inView(v: State, cross: Frame, grip: Frame): PairSlot | null {
  const best = Object.entries(openPairs(v)).sort((a, b) => hidden(a[1]) - hidden(b[1]))[0];
  return best && hidden(best[1]) <= 0.3 ? heldSlot(best[0] as PairSlot, grip, cross) : null;
}

export const words = (written: string) => written.split(/\s+/).filter(Boolean);
const s1 = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const turns = (n: number) => `${n} ${n === 1 ? "turn" : "turns"}`;

export interface SolveParts {
  f2l: RawF2l;
  /** The scrambled cube, and the turns of the cross. */
  scrambled: State;
  cross: readonly TimedMove[];
  /** The turns from the last pair on, and how many of them belong to the OLL (0: a skip). */
  last?: { moves: readonly TimedMove[]; oll: number };
  algs?: LastLayerAlgs;
  /** A good cross for this scramble, where one was worked out. */
  goodCross?: CrossWay | null;
  /** How the cube was held when the cross began; null: not known. */
  crossGrip?: Frame | null;
}

/** The dearest first. `about`: what is looked for, so that less of it will do. */
export function stopsOf(s: SolveParts, about: Wanted | null = null): Stop[] {
  const least = (kind: StopKind, ms: number) => (about?.kinds.includes(kind) ? KEEN * ms : ms);
  const { f2l: raw } = s;
  const { turns: ts, views, pairs, lost } = read(raw);
  const out: Stop[] = [];
  const top = raw.frame.face.U;
  /** The grip while move i was made; the cross frame where it is not known. */
  const gripAt = (i: number): Frame => {
    const g = raw.grip(Math.max(0, i));
    return g && g.face.D === raw.frame.face.D ? g : raw.frame;
  };
  const stateAt = (moves: number) => applyMoves(raw.start, raw.moves.slice(0, moves).map((m) => m.move).join(" "));
  const movesTo = (i: number) => (i > 0 ? ts[i - 1].last + 1 : 0);
  const crossTurns = turnsOf(s.cross, FREE_BEAT_MS);
  const letters = (frame: Frame, list: readonly { move: string; quarters: number }[]) => list.map((t) => heldLetter(frame, t.quarters === 2 ? `${t.move[0]}2` : t.move));

  if (s.goodCross && crossTurns.length - s.goodCross.tokens.length >= FROM_CROSS) {
    const g = s.goodCross;
    const frame = FRAMES[g.frameId];
    const over = crossTurns.length - g.tokens.length;
    const why = g.reasons.find((r) => !/more moves?$/.test(r));
    const idea = crossIdea(s.scrambled, g.tokens, frame, about?.idea, letters(frame, crossTurns));
    out.push({
      kind: "cross",
      n: 0,
      // without an idea how to see it, it is one more solution to look at
      ms: over * TURN_MS * (idea ? 1 : 0.4),
      title: `Your cross took ${turns(crossTurns.length)}. This one takes ${g.tokens.length}.`,
      text: idea ? `How to see it: ${idea.text[0].toLowerCase()}${idea.text.slice(1)}` : why ? `${cap(why)}.` : "It is also easy to turn.",
      frameId: frame.id,
      state: s.scrambled,
      show: { label: "A good cross", tokens: g.tokens, watch: null, ...(idea && { edges: idea.edges }) },
      own: { label: "Your cross", tokens: letters(frame, crossTurns), watch: null },
    });
  }

  const crossFrame = s.crossGrip?.face.D === raw.frame.face.D ? s.crossGrip : raw.frame;
  const crossTokens = letters(crossFrame, crossTurns);
  if (crossTurns.length > 1) {
    const gap = (i: number) => crossTurns[i].from - crossTurns[i - 1].to - rotatedIn(raw.rotations, crossTurns[i - 1].to, crossTurns[i].from);
    const at = crossTurns.slice(1).reduce((a, _, i) => (gap(i + 1) > gap(a) ? i + 1 : a), 1);
    const stop = gap(at) >= least("cross-stop", FROM_CROSS_STOP_MS) ? crossStopAt(s.scrambled, crossTokens, at, crossFrame) : null;
    if (stop)
      out.push({
        kind: "cross-stop",
        n: 0,
        ms: gap(at) - NORMAL_CROSS_STOP_MS,
        title: `You stopped for ${s1(gap(at))} in the cross, at turn ${at + 1} of ${crossTurns.length}.`,
        text: stop.text,
        frameId: crossFrame.id,
        state: s.scrambled,
        show: { label: "Your cross", tokens: crossTokens, watch: null, steps: stop.steps, ...(stop.edges.length && { edges: stop.edges }) },
        own: null,
      });
  }

  pairs.forEach((p, k) => {
    if (p.slots.length !== 1) return;
    const slot = p.slots[0];
    const begin = movesTo(p.first);
    const v = views[begin];
    const grip = gripAt(begin - 1);
    const name = (x: PairSlot, frame: Frame) => SLOT_WORDS[heldSlot(x, raw.frame, frame) ?? x];
    const wasted = lost.filter((l) => l.pair === k).reduce((a, l) => a + l.turns, 0);
    const held = (x: PairSlot, frame: Frame) => heldSlot(x, raw.frame, frame) ?? x;
    const own = (frame: Frame): Line => ({ label: `Yours, ${turns(p.used)}`, tokens: heldTokens(p.tokens, raw.frame, frame), watch: held(slot, frame) });
    // the whole cube was turned for it
    const rotated = k > 0 && searching(ts, p, top).some((i) => gapAfter(ts, i, FREE_BEAT_MS, raw.rotations).rotationMs > 0);

    const c = choiceOf(v, slot, p.used - wasted, views[ts[p.last].last + 1], raw.frame, grip);
    const easy = c?.passed ? goodSolution(view(stateAt(begin), grip), held(c.easy, grip)) : null;
    if (c && easy) {
      // held as before only where the way does not turn the whole cube
      const after = ROTATION.test(easy.written) ? null : inView(applyMoves(view(stateAt(begin), grip), easy.tokens.join(" ")), raw.frame, grip);
      const it = cap(name(c.easy, grip));
      out.push({
        kind: "choice",
        n: p.n,
        ms: c.saves * TURN_MS,
        title: `Here you took ${name(slot, grip)}. ${it} was ${c.joined || easy.turns <= READY ? "ready" : "easier"}.`,
        text: `${c.joined ? "It was joined already" : "Both its pieces were on top"}${rotated && !ROTATION.test(easy.written) ? ", with no turn of the whole cube" : ""}.${after ? ` After it the ${name(after, grip)} pair is in view.` : ""}${c.saves > p.used - easy.turns ? " The pairs after it get shorter too." : ""}`,
        frameId: grip.id,
        state: stateAt(begin),
        show: { label: `${it}, ${turns(easy.turns)}`, tokens: words(easy.written), watch: held(c.easy, grip) },
        own: own(grip),
      });
    } else if (p.good && clearlyBetter(p.good, p.tokens)) {
      // held as it went in: the way is for that slot
      const into = gripAt(ts[p.last].last);
      const good = goodSolution(view(stateAt(begin), into), heldSlot(slot, raw.frame, into) ?? slot) ?? p.good;
      if (into === raw.frame || clearlyBetter(good, heldTokens(p.tokens, raw.frame, into)))
        out.push({
          kind: "way",
          n: p.n,
          ms: (p.used - good.turns) * TURN_MS,
          title: `The ${name(slot, into)} pair took you ${turns(p.used)}. ${good.turns} are enough.`,
          text: good.caseId ? `It is ${good.caseId}. This way saves ${turns(p.used - good.turns)}${rotated && !ROTATION.test(good.written) ? " and needs no turn of the whole cube" : ""}.` : "One of its pieces was stuck in another slot. Take it out so that it meets the other one on top.",
          frameId: into.id,
          state: stateAt(begin),
          show: { label: `${cap(name(slot, into))}, ${turns(good.turns)}`, tokens: good === p.good && into !== raw.frame ? heldTokens(good.tokens, raw.frame, into) : words(good.written), watch: held(slot, into) },
          own: own(into),
        });
    }

    // the stop before it: what went before is when to look
    const wait = k > 0 ? gapBefore(ts, p, top, FREE_BEAT_MS, raw.rotations).waitMs + FREE_BEAT_MS : raw.crossMs === null || !ts.length ? 0 : ts[0].from - raw.crossMs;
    if (wait < least("wait", FROM_WAIT_MS)) return;
    const prev = k > 0 ? pairs[k - 1] : null;
    if (!prev && !crossTurns.length) return;
    const was = prev ? views[movesTo(prev.first)] : view(s.scrambled, raw.frame);
    const at = pairAt(was, slot);
    const then = pairAt(v, slot);
    if (!at || !then) return;
    const frame = prev ? gripAt(movesTo(prev.first)) : crossFrame;
    const what = prev ? "the pair before it" : "the cross";
    const seen = onTop(at) ? "Both its pieces were on top already" : at.corner < 12 ? "Its corner was on top already" : at.edge < 8 ? "Its edge was on top already" : null;
    const went = prev ? null : pieceJourney(s.scrambled, crossTokens, held(slot, frame), frame);
    out.push({
      kind: "wait",
      n: p.n,
      // what could not be seen teaches less
      ms: (wait - NORMAL_WAIT_MS) * (seen ? 1 : 0.4),
      title: `You stopped ${s1(wait)} before the ${name(slot, grip)} pair.`,
      text: went?.text ?? (seen ? `${seen} when you began ${what}.` : `Both its pieces were in slots, and came up during ${what}.`),
      frameId: frame.id,
      state: prev ? stateAt(movesTo(prev.first)) : s.scrambled,
      show: { label: prev ? "The pair before it" : "Your cross", tokens: prev ? heldTokens(prev.tokens, raw.frame, frame) : crossTokens, watch: held(slot, frame) },
      own: null,
    });
  });

  if (s.last && s.algs && raw.moves.length) {
    const end = raw.moves.at(-1)!.relativeMs;
    const at = [0, s.last.oll];
    (["oll", "pll"] as const).forEach((kind, i) => {
      const moves = s.last!.moves;
      if (!moves[at[i]] || (kind === "oll" && !s.last!.oll)) return;
      // turning the top to look belongs to the look: the longest gap up to the first turn of a side
      let now = at[i];
      const gap = (k: number) => moves[k].relativeMs - (k ? moves[k - 1].relativeMs : end);
      for (let k = at[i] + 1; k < moves.length && moves[k - 1].move[0] === top; k++) if (gap(k) > gap(now)) now = k;
      const look = gap(now);
      const state = applyMoves(stateAt(raw.moves.length), moves.slice(0, now).map((m) => m.move).join(" "));
      // as held: the algorithm is recognised from there
      const grip = gripAt(raw.moves.length + now - 1);
      const way = look >= least(kind, FROM_LOOK_MS) || (kind === "oll" && look >= least("before-oll", FROM_LOOK_MS)) ? lastLayerWay(view(state, grip), kind, s.algs!) : null;
      if (!way) return;
      const name = kind === "pll" ? `the ${way.caseId} perm` : way.caseId;
      const see = tellsIt(kind, state, grip);
      const title = `You looked ${s1(look)} at this ${kind.toUpperCase()}.`;
      if (look >= least(kind, FROM_LOOK_MS))
        out.push({
          kind,
          n: kind === "oll" ? 5 : 6,
          ms: look - NORMAL_LOOK_MS,
          title,
          text: see.length ? `It is ${name}. This tells it from here, without turning the cube.` : `It is ${name}.`,
          ...(see.length && { see }),
          frameId: grip.id,
          state,
          show: { label: way.own ? "Your algorithm" : "The usual algorithm", tokens: words(way.written), watch: null },
          own: null,
        });
      const p = pairs.at(-1);
      // the edges are there as soon as the pair is in, seen from where it went in
      if (kind !== "oll" || !p || p.slots.length !== 1 || look < least("before-oll", FROM_LOOK_MS)) return;
      const into = gripAt(ts[p.last].last);
      const edges = tellsIt("oll", stateAt(raw.moves.length), into)[0];
      if (!edges) return;
      out.push({
        kind: "before-oll",
        n: 5,
        ms: look - NORMAL_LOOK_MS,
        title: `You looked ${s1(look)} at the OLL after this pair.`,
        text: "Its edges can be seen while the pair goes in. Step through the pair and watch only the top. When it is in:",
        see: [edges],
        frameId: into.id,
        state: stateAt(movesTo(p.first)),
        show: { label: "Your last pair", tokens: heldTokens(p.tokens, raw.frame, into), watch: null },
        own: null,
      });
    });

    const l = lastTurnOf(applyMoves(stateAt(raw.moves.length), s.last.moves.slice(0, s.last.oll).map((m) => m.move).join(" ")), s.last.moves.slice(s.last.oll), raw.frame, FREE_BEAT_MS);
    if (l && l.waitMs >= least("last", FROM_LAST_MS))
      out.push({
        kind: "last",
        n: 7,
        ms: l.waitMs - NORMAL_LAST_MS,
        title: `You waited ${s1(l.waitMs)} before the last turn, ${l.turn}.`,
        text: l.text,
        frameId: l.hold.id,
        state: l.state,
        show: { label: `Your ${l.name} perm and the turn after it`, tokens: l.tokens, watch: null },
        own: null,
      });
  }
  return out.sort((a, b) => b.ms - a.ms);
}

/** How well a stop shows it: 0 best; null: not at all. */
export function rankOf(s: Stop, w: Wanted): number | null {
  const i = w.kinds.indexOf(s.kind);
  return i < 0 || (w.n && s.n !== w.n) || (w.slots && (!s.show.watch || !w.slots.includes(s.show.watch))) ? null : i;
}

export const MAX_STOPS = 3;
/** At most three, those that show the weakness first; then in the order of the solve. */
export function stopsToShow(stops: readonly Stop[], w: Wanted, max = MAX_STOPS): Stop[] {
  const rank = (s: Stop) => (rankOf(s, w) === null ? 1 : 0);
  return [...stops]
    .sort((a, b) => rank(a) - rank(b) || b.ms - a.ms)
    // one moment is one thing: not the stop before a pair and the pair itself
    .filter((s, i, all) => all.findIndex((o) => o.n === s.n) === i)
    .slice(0, max)
    .sort((a, b) => a.n - b.n);
}
const SIDE_AT: Record<string, readonly [number, number]> = { R: [1, 0], F: [0, 1], L: [-1, 0], B: [0, -1] };
/** The cross with some of its edges in full colour. */
const edgesRule =
  (sides: readonly Face[]): MaskRule =>
  (_f, c) =>
    c.kind === "center" || (c.kind === "edge" && c.pos[1] === -1 && sides.some((s) => c.pos[0] === SIDE_AT[s][0] && c.pos[2] === SIDE_AT[s][1])) ? "regular" : c.kind === "edge" && c.pos[1] === -1 ? "dim" : "ignored";

/** What is in colour while a line is stepped through; null: everything. Physical, as the players take it. */
export function maskOf(stop: Pick<Stop, "kind" | "frameId" | "state">, line: Line): Mask | null {
  const frame = FRAMES[stop.frameId];
  if (line.watch) return focusMask("pair", frame, line.watch, checks.solvedPairs(view(stop.state, frame)));
  if (line.edges) return buildMask(edgesRule(line.edges), frame);
  return stop.kind === "cross" || stop.kind === "cross-stop" ? focusMask("cross", frame) : stop.kind === "oll" || stop.kind === "before-oll" ? focusMask("oll", frame) : null;
}
