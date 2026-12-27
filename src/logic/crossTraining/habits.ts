/**
 * What stands out over many tries: the one or two things that cost something
 * again and again. One try says little (a stop can be a sneeze), so nothing
 * here is about a single one.
 *
 * Three questions, asked of the last tries (`LOOK_BACK`, the oldest are how it
 * used to be):
 *
 * - Which SITUATION costs extra moves, a stop, or a wait before the pair? What
 *   the situation is, is read from the case, not from what was done with it.
 * - WHERE do the stops come: at the start, or from the fourth move on? Then it
 *   is the plan. Or always between the same two turns, wherever those come?
 *   Then it is the hands (docs/coach/17-cross-theory.md, 5).
 * - Do tries PLANNED longer pass more often?
 *
 * Longer crosses cost more of everything, so a try is compared with what its
 * length explains. And because ten questions asked every ten tries will find
 * something in pure chance, the bar is high: `CLEAR` standard errors and a
 * difference worth caring about. On tries without any pattern it speaks up in
 * about 1 of 40 looks (the test beside this file). Usually it says nothing.
 *
 * Pure. The way to practise is a PracticeRef; the words for it are in
 * logic/practice/howTo.
 */

import { type Face, FRAMES, applyMoves, decodeState, reframe, toCubies } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { type CrossState, readCross } from "../crossCoach/crossModel";
import type { PracticeRef } from "../practice/howTo";
import { stopOf } from "./stops";
import { crossPart, isXCross } from "./firstPair";
import type { PassMark } from "./passMark";
import { IS, type SituationId } from "./situations";

/** Fewer tries than this say nothing. */
export const ENOUGH_TRIES = 10;
export const LOOK_BACK = 60;
/**
 * When nothing stands out: what that means after so many tries. A solver who
 * wastes two moves on every flipped edge at the bottom is found in 8 % of
 * made-up histories after 10 tries, 50 % after 20, 63 % after 30, 94 % after
 * 60. Before that, silence is no all-clear.
 */
export function nothingFound(tries: number): string {
  if (tries < ENOUGH_TRIES) return `Too early to say. Do ${ENOUGH_TRIES - tries} more.`;
  if (tries < LOOK_BACK) return `Nothing shows yet in your last ${tries} tries. That does not rule a weakness out: most show only after about ${LOOK_BACK}, so do about ${Math.ceil((LOOK_BACK - tries) / 10) * 10} more.`;
  return `Nothing stands out in your last ${LOOK_BACK} tries. A clear weakness would most likely have shown by now.`;
}
/** At least so many tries on each side of a comparison. */
const SIDE = 5;
const CLEAR = 3.2;
const SHOWN = 2;

export interface Habit {
  id: string;
  /** What happens, with its numbers. */
  text: string;
  how: PracticeRef;
}
interface Found extends Habit {
  /** How sure, in standard errors. */
  score: number;
}

/** Tries that say something about the user: planned, a new case, on their own. */
export const telling = (attempts: readonly TrainerAttempt[]): TrainerAttempt[] => attempts.filter((a) => a.trainMode === "plan" && !a.retry && !a.hintUsed);

// ─── the situations ───

const SITUATIONS: { id: SituationId; how: PracticeRef["id"]; when: string }[] = [
  { id: "flipped-bottom", how: "cross-flipped-bottom", when: "with an edge in the bottom layer the wrong way round" },
  { id: "flipped-top", how: "cross-flipped-top", when: "with an edge in the top layer the wrong way round" },
  { id: "swapped", how: "cross-swapped", when: "with two bottom edges beside each other that have changed places" },
  { id: "along", how: "cross-along", when: "where one turn has to do two jobs" },
  { id: "bottom-turn", how: "cross-bottom-turn", when: "that need a turn of the bottom before the end" },
];

const crossOf = (a: TrainerAttempt): CrossState | null => {
  const state = a.caseState ? decodeState(a.caseState) : null;
  const frame = FRAMES.find((f) => f.id === a.frameId);
  return state && frame ? readCross(reframe(state, frame)) : null;
};

/** A piece of the first pair was in a slot, not on top, when the cross was done. Null: can't be told. */
function pairHidden(a: TrainerAttempt): boolean | null {
  const state = a.caseState ? decodeState(a.caseState) : null;
  const frame = FRAMES.find((f) => f.id === a.frameId);
  const p = a.firstPair;
  if (!state || !frame || !p || p.waitMs === null || p.slots.length !== 1) return null;
  const c = toCubies(reframe(applyMoves(state, a.moves.slice(0, p.crossTurns).map((m) => m.move).join(" ")), frame));
  const slot = (["FR", "FL", "BL", "BR"] as `${Face}${Face}`[]).indexOf(p.slots[0] as "FR");
  return !c || slot < 0 ? null : c.cp.indexOf(4 + slot) >= 4 || c.ep.indexOf(8 + slot) >= 8;
}

// ─── comparing ───

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const spread = (xs: readonly number[], m = mean(xs)) => xs.reduce((a, x) => a + (x - m) ** 2, 0);

interface Row {
  yes: boolean;
  value: number;
  length: number;
}

/** How much more it is with than without, in standard errors, for crosses of the same length; 0 when there is too little to compare. */
function compare(rows: readonly Row[]): { score: number; withIt: number; without: number } {
  const of = (yes: boolean) => rows.filter((r) => r.yes === yes);
  const [a, b] = [of(true), of(false)];
  if (a.length < SIDE || b.length < SIDE) return { score: 0, withIt: 0, without: 0 };
  // What the length explains, from both sides on their own, so that the difference between them stays.
  const slopeParts = [a, b].map((g) => {
    const [ml, mv] = [mean(g.map((r) => r.length)), mean(g.map((r) => r.value))];
    return { up: g.reduce((s, r) => s + (r.length - ml) * (r.value - mv), 0), down: spread(g.map((r) => r.length)) };
  });
  const down = slopeParts[0].down + slopeParts[1].down;
  const slope = down > 0 ? (slopeParts[0].up + slopeParts[1].up) / down : 0;
  const fair = (g: readonly Row[]) => g.map((r) => r.value - slope * r.length);
  const [fa, fb] = [fair(a), fair(b)];
  const variance = (spread(fa) + spread(fb)) / (a.length + b.length - (down > 0 ? 3 : 2));
  // Never surer than a tenth of a unit of noise allows: a handful of equal values is no proof.
  const error = Math.sqrt(Math.max(variance, 0.01) * (1 / a.length + 1 / b.length));
  return { score: (mean(fa) - mean(fb)) / error, withIt: mean(a.map((r) => r.value)), without: mean(b.map((r) => r.value)) };
}

/** Of these, the kind the try `a` belongs to: then the way to see it is worth showing at once. */
export function costlyKind(found: readonly Habit[], a: TrainerAttempt): SituationId | null {
  const s = crossOf(a);
  return (s && SITUATIONS.find((x) => found.some((h) => h.id === x.id) && IS[x.id](s))?.id) ?? null;
}

const sec = (s: number) => `${s.toFixed(1)} s`;

/** So many stops before it is asked which turns they were at, and so many of them at the same two. Rules of thumb. */
const STOPS_FOR_PAIR = 8;
const AT_PAIR = 4;
/** Some thirty pairs of turns come up in ten crosses: each has to be far outside chance. */
const PAIR_CHANCE = 0.0005;

/** The two turns the stops keep coming at; null: no two stand out. */
function stopPair(stops: readonly { at: number; turns: readonly string[] }[]): { before: string; turn: string; within: string[]; n: number; score: number } | null {
  if (stops.length < STOPS_FOR_PAIR) return null;
  const hits = new Map<string, number>();
  for (const s of stops) hits.set(`${s.turns[s.at - 2]} ${s.turns[s.at - 1]}`, (hits.get(`${s.turns[s.at - 2]} ${s.turns[s.at - 1]}`) ?? 0) + 1);
  const [key, n] = [...hits].sort((a, b) => b[1] - a[1])[0];
  const [before, turn] = key.split(" ");
  // Always at the same place in the cross as well: that may be the plan.
  const places = new Set(stops.filter((s) => s.turns[s.at - 2] === before && s.turns[s.at - 1] === turn).map((s) => s.at));
  if (n < AT_PAIR || places.size < 2) return null;
  // A stop that comes anywhere falls on this pair as often as the pair is among the turns.
  const chances = stops.map((s) => s.turns.slice(1).filter((t, i) => t === turn && s.turns[i] === before).length / (s.turns.length - 1));
  let ways = [1];
  for (const p of chances) ways = [...ways, 0].map((w, k) => w * (1 - p) + (k ? ways[k - 1] * p : 0));
  const byChance = ways.slice(n).reduce((a, b) => a + b, 0);
  if (byChance > PAIR_CHANCE) return null;
  // What comes most often around it is what is practised.
  const around = new Map<string, number>();
  for (const s of stops) if (s.turns[s.at - 2] === before && s.turns[s.at - 1] === turn) {
    const w = s.turns.slice(s.at - 2 > 0 && s.at === s.turns.length ? s.at - 3 : s.at - 2).slice(0, 3).join(" ");
    around.set(w, (around.get(w) ?? 0) + 1);
  }
  const within = [...around].sort((a, b) => b[1] - a[1])[0][0].split(" ");
  const mean = chances.reduce((a, b) => a + b, 0);
  return { before, turn, within, n, score: (n - mean) / Math.sqrt(Math.max(0.25, chances.reduce((a, p) => a + p * (1 - p), 0))) };
}

/** At most two, the clearest first; [] when nothing is clear. */
export function habits(attempts: readonly TrainerAttempt[], mark: PassMark): Habit[] {
  const tries = telling(attempts).slice(-LOOK_BACK);
  if (tries.length < ENOUGH_TRIES) return [];
  const found: Found[] = [];
  // Following a piece the cross may be slow and long: only the answer is judged there.
  const whole = tries.filter((a) => !a.isDNF && !a.follow && !isXCross(a) && a.optimalLength > 0);
  const cases = whole.flatMap((a) => {
    const s = crossOf(a);
    return s ? [{ a, s }] : [];
  });

  for (const x of SITUATIONS) {
    const rows = (value: (a: TrainerAttempt) => number) => cases.map(({ a, s }) => ({ yes: IS[x.id](s), value: value(a), length: a.optimalLength }));
    const over = compare(rows((a) => Math.max(0, a.overhead)));
    // A stop of ten seconds is no worse a sign than one of three.
    const stop = compare(rows((a) => Math.min(3, (a.longestPauseMs ?? 0) / 1000)));
    const of = [
      { ...over, enough: 0.7, text: `Crosses ${x.when} cost you ${over.withIt.toFixed(1)} extra turns, the others ${over.without.toFixed(1)}.` },
      { ...stop, enough: 0.25, text: `In crosses ${x.when} your longest stop is ${sec(stop.withIt)} on average, in the others ${sec(stop.without)}.` },
    ].filter((c) => c.score >= CLEAR && c.withIt - c.without >= c.enough);
    // One thing about one situation is enough.
    const best = of.sort((p, q) => q.score - p.score)[0];
    if (best) found.push({ id: x.id, text: best.text, how: { id: x.how }, score: best.score });
  }

  const hidden = whole.flatMap((a) => {
    const yes = pairHidden(a);
    return yes === null ? [] : [{ yes, value: Math.min(4, a.firstPair!.waitMs! / 1000), length: a.optimalLength }];
  });
  const wait = compare(hidden);
  if (wait.score >= CLEAR && wait.withIt - wait.without >= 0.25)
    found.push({ id: "hidden-pair", score: wait.score, how: { id: "hidden-piece" }, text: `When a piece of your first pair was in a slot, you waited ${sec(wait.withIt)} for it. With both pieces on top it was ${sec(wait.without)}.` });

  // Where the stops come: always at the same two turns, against how often those come up in these crosses. Else early or late, against stops that come anywhere.
  const stops = whole.flatMap((a) => {
    const p = stopOf(a);
    const moves = a.firstPair?.crossMoves ?? a.moveCount;
    return p && p.ms > mark.maxPauseMs && moves >= 4 && !p.inside ? [{ at: p.beforeMove, moves, turns: p.turns }] : [];
  });
  const LATE = 4;
  const byChance = stops.map((s) => (s.moves - LATE + 1) / (s.moves - 1));
  const late = stops.filter((s) => s.at >= LATE).length;
  const surprise = (late - byChance.reduce((a, b) => a + b, 0)) / Math.sqrt(Math.max(0.25, byChance.reduce((a, p) => a + p * (1 - p), 0)));
  const pair = stopPair(stops);
  if (!pair && stops.length >= SIDE && surprise >= CLEAR - 0.6)
    found.push({ id: "stops-late", score: surprise, how: { id: "cross-stops" }, text: `${late} of ${stops.length} stops came after turn 3. Plan to the last turn.` });
  if (!pair && stops.length >= SIDE && -surprise >= CLEAR - 0.6)
    found.push({ id: "stops-early", score: -surprise, how: { id: "cross-stops" }, text: `${stops.length - late} of ${stops.length} stops came within the first three turns. Start when you know the last one.` });

  if (pair)
    found.push({ id: "stops-pair", score: pair.score, how: { id: "slow-turns", sequence: [pair.before, pair.turn], within: pair.within }, text: `${pair.n} of ${stops.length} stops were at ${pair.turn} after ${pair.before}. Practise that, or hold the cube another way.` });

  // Planning time against the result.
  const planned = tries.filter((a) => a.planMs !== undefined && a.planMs <= 60_000);
  if (planned.length >= 2 * SIDE) {
    const middle = [...planned.map((a) => a.planMs!)].sort((a, b) => a - b)[planned.length >> 1];
    const rows = planned.map((a) => ({ yes: a.planMs! >= middle, value: a.passed ? 1 : 0, length: a.optimalLength }));
    const c = compare(rows);
    const passed = (yes: boolean) => `${rows.filter((r) => r.yes === yes && r.value).length} of ${rows.filter((r) => r.yes === yes).length}`;
    if (c.score >= CLEAR && c.withIt - c.without >= 0.3)
      found.push({ id: "plan-longer", score: c.score, how: { id: "plan-longer" }, text: `Of the tries you planned for ${sec(middle / 1000)} or longer, ${passed(true)} passed, of the shorter ones ${passed(false)}.` });
  }

  return found
    .sort((a, b) => b.score - a.score)
    .slice(0, SHOWN)
    .map(({ id, text, how }) => ({ id, text, how }));
}
