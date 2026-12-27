/**
 * The moments of a solve worth stopping at with a coach: one position, what
 * the solver did there, and what was there to be seen or done.
 *
 *   choice  a clearly easier pair was passed over (choice.ts)
 *   way     the pair took clearly more turns than a good way (f2lPatterns/good)
 *   wait    a long stop before a pair. The position is the one BEFORE the turns
 *           that came just before it: that is when to look for its pieces
 *   cross   it took more turns than a good one
 *   oll     a long look at the OLL
 *   pll     … at the PLL
 *
 * Each has to be worth something by itself (the FROM_ limits). `ms` is about
 * what it cost and only ranks them: a turn counted as TURN_MS, a wait as what
 * it was over a normal one. So the first is the one that mattered most.
 *
 * Said as the cube was held then, where the gyroscope knows it. Pure.
 */

import { FRAMES, type Frame, type Mask, type State, applyMoves, checks, view } from "@wodzik/cubecore/core";
import { clearlyBetter, goodSolution } from "../f2lPatterns/good";
import { SLOT_WORDS, heldSlot, heldTokens } from "../f2lPatterns/held";
import { FREE_BEAT_MS, type RawF2l, read } from "../f2lPatterns/rows";
import { onTop, pairAt } from "../f2lPatterns/where";
import { focusMask } from "../stepFocus";
import { heldLetter } from "../insights/held";
import { type PairSlot, type TimedMove, gapAfter, gapBefore, searching, turnsOf } from "../lookahead/turns";
import { choiceOf } from "./choice";
import { hidden, openPairs } from "./pieces";
import { lastLayerWay } from "./solve";
import type { PracticeRef } from "../practice/howTo";
import type { CrossWay, LastLayerAlgs } from "./types";

export type StopKind = "cross" | "choice" | "way" | "wait" | "oll" | "pll";
/** Turns to be stepped through from a position. */
export interface Line {
  /** "Front right, as you did it". */
  label: string;
  /** As it is turned, letters of the stop's frame. */
  tokens: string[];
  /** The pair to watch, as held in the stop's frame; null: the cross or the last layer, by the stop's kind. */
  watch: PairSlot | null;
}
export interface Stop {
  kind: StopKind;
  /** The pair in the order, 1 … 4; 0: the cross; 5: OLL, 6: PLL. */
  n: number;
  /** About what it cost. */
  ms: number;
  /** What happened, in one sentence, and what was there. */
  title: string;
  text: string;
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
}

/** The dearest first. */
export function stopsOf(s: SolveParts): Stop[] {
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
    out.push({
      kind: "cross",
      n: 0,
      ms: over * TURN_MS,
      title: `Your cross took ${turns(crossTurns.length)}. This one takes ${g.tokens.length}.`,
      text: why ? `${cap(why)}.` : "It is also easy to turn.",
      frameId: frame.id,
      state: s.scrambled,
      show: { label: "A good cross", tokens: g.tokens, watch: null },
      own: { label: "Your cross", tokens: letters(frame, crossTurns), watch: null },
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
          show: { label: `${cap(name(slot, into))}, ${turns(good.turns)}`, tokens: good === p.good ? heldTokens(good.tokens, raw.frame, into) : words(good.written), watch: held(slot, into) },
          own: own(into),
        });
    }

    // the stop before it: what went before is when to look
    const wait = k > 0 ? gapBefore(ts, p, top, FREE_BEAT_MS, raw.rotations).waitMs + FREE_BEAT_MS : raw.crossMs === null || !ts.length ? 0 : ts[0].from - raw.crossMs;
    if (wait < FROM_WAIT_MS) return;
    const prev = k > 0 ? pairs[k - 1] : null;
    if (!prev && !crossTurns.length) return;
    const was = prev ? views[movesTo(prev.first)] : view(s.scrambled, raw.frame);
    const at = pairAt(was, slot);
    const then = pairAt(v, slot);
    if (!at || !then) return;
    const frame = prev ? gripAt(movesTo(prev.first)) : raw.frame;
    const what = prev ? "the pair before it" : "the cross";
    const seen = onTop(at) ? "Both its pieces were on top already" : at.corner < 12 ? "Its corner was on top already" : at.edge < 8 ? "Its edge was on top already" : null;
    out.push({
      kind: "wait",
      n: p.n,
      // what could not be seen teaches less
      ms: (wait - NORMAL_WAIT_MS) * (seen ? 1 : 0.4),
      title: `You stopped ${s1(wait)} before the ${name(slot, grip)} pair.`,
      text: seen ? `${seen} when you began ${what}.` : `Both its pieces were in slots, and came up during ${what}.`,
      frameId: frame.id,
      state: prev ? stateAt(movesTo(prev.first)) : s.scrambled,
      show: { label: prev ? "The pair before it" : "Your cross", tokens: prev ? heldTokens(prev.tokens, raw.frame, frame) : letters(frame, crossTurns), watch: held(slot, frame) },
      own: null,
    });
  });

  if (s.last && s.algs && raw.moves.length) {
    const end = raw.moves.at(-1)!.relativeMs;
    const at = [0, s.last.oll];
    (["oll", "pll"] as const).forEach((kind, i) => {
      const moves = s.last!.moves;
      const first = moves[at[i]];
      if (!first || (kind === "oll" && !s.last!.oll)) return;
      const look = first.relativeMs - (at[i] ? moves[at[i] - 1].relativeMs : end);
      if (look < FROM_LOOK_MS) return;
      const state = applyMoves(stateAt(raw.moves.length), moves.slice(0, at[i]).map((m) => m.move).join(" "));
      // as held: the algorithm is recognised from there
      const grip = gripAt(raw.moves.length + at[i] - 1);
      const way = lastLayerWay(view(state, grip), kind, s.algs!);
      if (!way) return;
      const name = kind === "pll" ? `the ${way.caseId} perm` : way.caseId;
      out.push({
        kind,
        n: kind === "oll" ? 5 : 6,
        ms: look - NORMAL_LOOK_MS,
        title: `You looked ${s1(look)} at this ${kind.toUpperCase()}.`,
        text: kind === "oll" ? `It is ${name}. Look at the edges on top first, then at where the corners point.` : `It is ${name}. Two sides are enough: look for two corners of one colour, then for equal stickers next to each other.`,
        frameId: grip.id,
        state,
        show: { label: way.own ? "Your algorithm" : "The usual algorithm", tokens: words(way.written), watch: null },
        own: null,
      });
    });
  }
  return out.sort((a, b) => b.ms - a.ms);
}

/** What the coach is at: a practice entry (practice/howTo), and the part of the solve (coach/types PartId). */
export interface Weakness {
  how: Pick<PracticeRef, "id" | "pair" | "slots"> | null;
  part: string | null;
}
/** The stops that show it: these kinds, the first one best, and only at this place and in these slots where it is about them. */
export interface Wanted {
  kinds: StopKind[];
  n?: number;
  slots?: readonly PairSlot[];
}
const WAITS = /^(f2l-pauses|late-pair|hidden-piece|after-long|after-back|pace-limit|slot-unseen|case-late|rotations|undo-start)$/;
const WAYS = /^(f2l-moves|f2l-speed|case-long|stuck-piece|slot-slow|undo-inside|pair-stop)$/;
/** No kinds: there is no moment to look at (an algorithm turned slowly, the last turn). */
export function wantedFor({ how, part }: Weakness): Wanted {
  const id = how?.id ?? "";
  const slots = how?.slots?.length ? { slots: how.slots as readonly PairSlot[] } : {};
  if (id === "pair-choice") return { kinds: ["choice"] };
  if (id === "first-pair") return { kinds: ["wait"], n: 1 };
  if (id === "second-pair") return { kinds: ["wait"], n: 2 };
  if (id === "late-pair" && how?.pair) return { kinds: ["wait"], n: how.pair };
  if (WAITS.test(id)) return { kinds: ["wait"], ...slots };
  if (WAYS.test(id)) return { kinds: slots.slots ? ["way"] : ["way", "choice"], ...slots };
  if (id === "cross-moves") return { kinds: ["cross"] };
  if (id === "oll-see" || part === "oll_recog") return { kinds: ["oll"] };
  if (id === "pll-see" || part === "pll_recog") return { kinds: ["pll"] };
  if (id) return { kinds: [] };
  return { kinds: part === "f2l_wait" ? ["wait"] : part === "f2l_turn" ? ["way", "choice"] : part === "cross" ? ["cross"] : [] };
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
/** How well a solve shows it: what its stops of that kind cost; 0: not at all, or too little for two stops. */
export function shows(stops: readonly Stop[], w: Wanted): number {
  const list = stopsToShow(stops, w);
  const mine = list.filter((s) => rankOf(s, w) !== null);
  if (!mine.length || list.length < 2) return 0;
  // one disaster shows itself, not the habit
  return mine.reduce((a, s) => a + Math.min(1800, s.ms), 0) + 0.2 * list.filter((s) => !mine.includes(s)).reduce((a, s) => a + Math.min(1000, s.ms), 0);
}

/** What is in colour while a line is stepped through; null: everything. Physical, as the players take it. */
export function maskOf(stop: Pick<Stop, "kind" | "frameId" | "state">, line: Line): Mask | null {
  const frame = FRAMES[stop.frameId];
  if (line.watch) return focusMask("pair", frame, line.watch, checks.solvedPairs(view(stop.state, frame)));
  return stop.kind === "cross" ? focusMask("cross", frame) : stop.kind === "oll" ? focusMask("oll", frame) : null;
}
