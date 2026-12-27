/**
 * What the drill says after a try: passed or not, and one fact. "You stopped"
 * and "you turned the top back and forth", never "you did not look ahead" or
 * "you guessed": turns and gaps are all the cube can see. What it means is
 * for many tries to show (logic/f2lPatterns).
 *
 * Pure.
 */

import type { Frame } from "@wodzik/cubecore/core";
import type { SolveLinePart } from "../../components/SolveLine";
import { judgedTime } from "../algDrill/judged";
import { SLOT_WORDS } from "../f2lPatterns/held";
import { slotColours } from "../stepFocus";
import type { InSlot, LostMoment, PairGap, Verdict } from "./judge";
import { type Move, STEPS, type Step, easier } from "./steps";
import { type Evidence, hadOf } from "./shown";
import type { PairSlot } from "./turns";

const s1 = (ms: number) => (ms / 1000).toFixed(1);
/** With its unit, never on two lines. */
export const sec = (ms: number) => `${s1(ms)}\u00a0s`;
export const pairName = (pair: number) => ["first", "second", "third", "last"][pair - 1];

export const headline = (v: Verdict): string => (v.passed ? "Passed" : v.asked.length ? "With help" : "Not passed");

const pairWords = (held: PairSlot | null, pair: number) => `the ${held ? SLOT_WORDS[held] : pairName(pair)} pair`;
export const worstLost = (v: Verdict): LostMoment | null => v.lost.reduce<LostMoment | null>((a, l) => (!a || l.turns > a.turns ? l : a), null);

export function lostText(l: LostMoment): string {
  const pair = pairWords(l.held, l.pair);
  switch (l.kind) {
    case "to-and-fro":
      return `You turned the top back and forth ${l.before ? "before" : "at"} ${pair}.`;
    case "undone":
      return `At ${pair} you made ${l.turns > 2 ? "some turns" : "a turn"} and took ${l.turns > 2 ? "them" : "it"} back.`;
    case "detour":
      return l.beganHeld && l.held ? `You got ${pairWords(l.beganHeld, l.pair)} ready, then put the ${SLOT_WORDS[l.held]} one in.` : `${l.turns} turns at ${pair} brought it no closer.`;
    case "wrong":
      // the pair it is about need not be the one that was being solved
      if (l.wrong === "broken") return l.held ? `You took ${pair} out again.` : `You took a finished pair out again, at the ${pairName(l.pair)} pair.`;
      return l.wrong === "slot" ? `${pair[0].toUpperCase()}${pair.slice(1)} went into the wrong slot first.` : `${pair[0].toUpperCase()}${pair.slice(1)} went in the wrong way round first.`;
  }
}

/** "green-red": the pair as it can be found on the cube. */
export const pairColours = (slot: PairSlot, v: Pick<Verdict, "frame">): string => slotColours(slot, v.frame).join("-");
const slotName = (s: InSlot, v: Verdict) => `the ${s.held ? SLOT_WORDS[s.held] : pairColours(s.slot, v)} slot`;
/** Where the pieces were when the looking began: "Its edge was in the back left slot." */
export function whereText(g: PairGap, v: Verdict): string {
  const { corner, edge } = g;
  if (!corner && !edge) return "Both its pieces were on top.";
  const own = (s: InSlot | null) => s?.slot === g.slot;
  if (own(corner) && own(edge)) return "It was in its slot, the wrong way round.";
  const at = (s: InSlot) => (own(s) ? "in its own slot" : `in ${slotName(s, v)}`);
  if (corner && edge) return corner.slot === edge.slot ? `Both its pieces were ${at(corner)}.` : `Its corner was ${at(corner)}, its edge ${at(edge)}.`;
  return corner ? `Its corner was ${at(corner)}.` : `Its edge was ${at(edge!)}.`;
}
export const worstInside = (v: Verdict) => v.inside.reduce<Verdict["inside"][number] | null>((a, g) => (!a || g.waitMs > a.waitMs ? g : a), null);

/** "You stopped 0.8 s in the third pair, green-red." */
export const stoppedIn = (ms: number, pair: number, colours: string) => `You stopped ${sec(ms)} in the ${pairName(pair)} pair${colours && `, ${colours}`}.`;

/** The one fact. */
export function fact(v: Verdict): string {
  if (v.why === "asked") return v.asked[0].slot ? `You asked for ${pairColours(v.asked[0].slot, v)}.` : "You asked for a pair.";
  if (v.why === "stop") return `You stopped ${sec(v.worst!.waitMs)} before ${pairColours(v.worst!.slot, v)}. ${whereText(v.worst!, v)}`;
  if (v.why === "inside") {
    const i = worstInside(v)!;
    const slot = v.pairs[pairIndex(v, i.pair)]?.slots[0];
    const name = slot ? pairColours(slot, v) : `the ${pairName(i.pair)} pair`;
    return i.before ? `You turned the top, then looked ${sec(i.waitMs)} for ${name}.` : stoppedIn(i.waitMs, i.pair, slot ? name : "");
  }
  // which pairs, says hadText
  if (v.why === "next") return "You did not have the next pair.";
  if (v.why === "lost") return lostText(worstLost(v)!);
  if (v.why === "slow") return `${judgedTime(v.timeMs - v.limitMs!, 0)} slower than the beat.`;
  if (v.needed === null) return `${v.turns} turns.`;
  return v.turns > v.needed ? `${v.turns} turns, about ${v.needed} needed.` : v.turns === v.needed ? `${v.turns} turns, no more than good solutions take.` : `${v.turns} turns, ${v.needed - v.turns} fewer than good solutions usually take.`;
}

/** Which of the drawn pairs has this number (two can go in at once). */
const pairIndex = (v: Verdict, pair: number) => {
  let n = 1;
  return v.pairs.findIndex((p) => (n += p.slots.length) > pair);
};

const LOST_COLOUR = "var(--color-gray-700)";
/** Drawn this wide where looking was free: there is a gap, its length is nobody's business. */
const LOOK_MS = 250;
/** The moments of a try without its free pauses. */
function cutLooks(v: Verdict): (ms: number) => number {
  return (ms) => ms - v.looks.reduce((a, l) => a + Math.max(0, Math.min(ms, l.toMs) - l.fromMs - LOOK_MS), 0);
}
/** The try as a line: pairs solid, what was waited empty, turns that achieved nothing grey. What it failed on carries a label. */
export function lineParts(v: Verdict, shades: readonly [string, string]): SolveLinePart[] {
  const at = cutLooks(v);
  const looks = v.looks.map((l) => ({ fromMs: l.fromMs, waitMs: l.toMs - l.fromMs, label: undefined }));
  return linePartsOf(v, shades, looks).map((p) => ({ ...p, from: at(p.from), to: at(p.to) }));
}
function linePartsOf(v: Verdict, shades: readonly [string, string], looks: readonly { fromMs: number; waitMs: number; label: undefined }[]): SolveLinePart[] {
  const waits = [...v.gaps.filter((g) => g.stop).map((g) => ({ ...g, label: v.why === "stop" && g === v.worst ? `${s1(g.waitMs)} before the ${pairName(g.pair)}` : undefined })), ...v.inside.map((g) => ({ ...g, label: v.why === "inside" && g === worstInside(v) ? `${s1(g.waitMs)} inside` : undefined })), ...looks].sort((a, b) => a.fromMs - b.fromMs);
  const worst = v.why === "lost" ? worstLost(v) : null;
  const out: SolveLinePart[] = [];
  v.pairs.forEach((p, k) => {
    // each pair begins where the one before ended, so that only a stop is empty
    let at = k === 0 ? 0 : v.pairs[k - 1].toMs;
    const colour = shades[k % 2];
    for (const w of waits.filter((x) => x.fromMs >= at && x.fromMs < p.toMs)) {
      if (w.fromMs > at) out.push({ from: at, to: w.fromMs, colour });
      out.push({ from: w.fromMs, to: w.fromMs + w.waitMs, label: w.label });
      at = w.fromMs + w.waitMs;
    }
    out.push({ from: at, to: p.toMs, colour });
  });
  return v.lost.reduce((parts, l) => greyed(parts, l, l === worst ? `${l.turns} turns for nothing` : undefined), out);
}
/** The same line with the solid between two moments in grey. */
function greyed(parts: readonly SolveLinePart[], l: LostMoment, label?: string): SolveLinePart[] {
  let named = false;
  return parts.flatMap((p) => {
    const from = Math.max(p.from, l.fromMs);
    const to = Math.min(p.to, l.toMs);
    if (!p.colour || to <= from) return [p];
    const mine: SolveLinePart = { from, to, colour: LOST_COLOUR, label: named ? undefined : label };
    named = true;
    return [...(from > p.from ? [{ ...p, to: from }] : []), mine, ...(to < p.to ? [{ ...p, from: to, label: undefined }] : [])];
  });
}

// ─── the steps ───

/** What a try has to show, for "…, in 6 of 8". `show`: the next pair is asked for with the cube, so it is what counts. */
export const askedOf = (step: Exclude<Step, "beat">, show: boolean): string =>
  step === "two" ? "No stop from the first pair to the second and from the third to the last and no turns for nothing" : show ? "The next pair found, and no stop inside this one" : "No stop inside a pair and no turns for nothing";

/** What it is, for somebody who has never heard the word. */
export const WHAT = "Lookahead is finding the next pair while you turn this one.";
export const STEP_LINE: Record<Step, string> = {
  find: "Look as long as you like before each pair.",
  two: "Look, then turn two pairs without a stop.",
  beat: "One turn on every beat.",
};

export interface Prompt {
  title: string;
  line: string | null;
}
/**
 * What stands there while there is time to read; null: the hands are at it.
 * `pairsIn`: a pair just went in; null: nothing is turned yet. `show`: the
 * next pair is to be shown. `learn`: it has never been done, so how it is done.
 */
export function prompt(step: Step, pairsIn: number | null, show = false, learn = false): Prompt | null {
  const how = learn ? `Lift the slot of the ${pairsIn === null ? "second" : "later"} one and put it back. Front right is R R'. Then turn.` : `Show ${pairsIn === null ? "the second one" : "it"}, then turn.`;
  if (pairsIn === null)
    return step === "find"
      ? { title: "Find two pairs before you turn", line: show ? how : "Then turn the first one with your eyes on the second." }
      : step === "two"
        ? { title: "Find two pairs, as long as you like", line: "Then turn both without a stop." }
        : { title: "Find your first pair, then go with the beat", line: null };
  if (step === "find") {
    if (pairsIn === 3) return { title: "Now the last pair", line: null };
    // two are left: which is the later one is plain
    if (show && pairsIn === 2) return { title: "Find the last two", line: "Then turn both, without looking again." };
    return { title: "Find the pair after the next one", line: show ? how : "Then turn, with your eyes on it." };
  }
  return step === "two" && pairsIn === 2 ? { title: "Now find the last two", line: "Then turn both without a stop." } : null;
}
/** Shown: the cube understood which. */
export const shownPrompt = (slot: PairSlot, frame: Frame): Prompt => ({ title: `${capital(slotColours(slot, frame).join("-"))} comes after this one`, line: "Now turn, with your eyes on it." });
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "You had the next pair 2 of 3 times. You showed green-red, then took blue-orange." */
export function hadText(es: readonly Evidence[], frame: Frame): string | null {
  if (!es.length) return null;
  const { had, n } = hadOf(es);
  const name = (s: PairSlot) => slotColours(s, frame).join("-");
  const first = es.find((e) => !e.had);
  const what = !first ? "" : first.why === "other" ? ` You showed ${name(first.slot)}, then took ${name(first.took!)}.` : first.why === "again" ? ` You had to look for ${name(first.slot)} again.` : ` You asked for ${name(first.slot)}.`;
  return `${hadLine(had, n)}${what}`;
}
export const hadLine = (had: number, n: number) => `You had the next pair ${had} of ${n} ${n === 1 ? "time" : "times"}.`;

const GO: Record<Step, string> = { find: "finding the next pair first", two: "two pairs in one go", beat: "turning to the beat" };
/** After a set: what comes next on the ladder; null: more of the same. */
export function moveText(from: Step, m: Move): string | null {
  if (m.why === "up") return `The second good day. Next: ${GO[m.step]}.`;
  if (m.why === "down") return `That is too early${from === "beat" ? ", for the second day" : ""}. Back to ${GO[m.step]} for now.`;
  if (m.notHad) return `Have it 4 times in 5, then comes ${GO[STEPS[STEPS.indexOf(from) + 1]]}.`;
  return m.first ? `One more day like this, then ${GO[STEPS[STEPS.indexOf(from) + 1]]}.` : null;
}
/** Four missed in a row: what to do differently. */
export function haltText(step: Step, bottom: string): string {
  const other = easier(step);
  if (other === "two") return "Leave the beat for a while: take two pairs in one go, and look as long as you like before them.";
  if (other === "find") return "Go one step back: look before every pair, not only before every second one.";
  return `Do not guess your way on: turn the ${bottom} side four times when you do not see the next pair. It shows you where it is.`;
}

// ─── help ───

const named = (slot: PairSlot, frame: Frame) => slotColours(slot, frame).join("-");
export const helpTitle = (slot: PairSlot, frame: Frame) => `Take ${named(slot, frame)}`;
/** `name`: a slot as the cube is held. */
export function helpWhere(w: { slot: PairSlot; corner: PairSlot | null; edge: PairSlot | null }, name: (s: PairSlot) => PairSlot | null): string {
  const at = (s: PairSlot | null) => {
    if (!s) return "on top";
    const held = name(s);
    return s === w.slot ? "in its own slot" : held ? `in the ${SLOT_WORDS[held]} slot` : "in another slot";
  };
  const [c, e] = [at(w.corner), at(w.edge)];
  return c === e ? `Both its pieces are ${c}.` : `Its corner is ${c}, its edge ${e}.`;
}
