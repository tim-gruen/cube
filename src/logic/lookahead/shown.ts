/**
 * "Where is your next pair?", answered with the cube and not with a mouse:
 * before a pair is turned the slot of the one AFTER it is lifted, one quarter
 * turn of a side up and straight back down (R R' for the front right one).
 *
 * Why this sign (tried against two others, docs/coach/03-advice.md):
 * - it says which pair by itself. Of a side's two ways round each lifts
 *   another slot, so the eight there-and-backs name the four slots, and they
 *   do so by the cube's own colours: how the cube is held does not matter, and
 *   no gyroscope is needed;
 * - it points at the place, there is nothing to translate;
 * - it leaves the cube as it was. No solution holds it: a turn and its undoing
 *   side by side are two turns for nothing;
 * - the sides are what the hands are on.
 *
 * What it then proves. Naming a slot is cheap, so the naming counts for
 * nothing; what counts is what follows (`evidence`). The shown pair was had
 * when it is the next one that goes in, without help, and without a new search
 * where only turning was left: after the pair behind it has been shown too, or
 * before the last pair, where nothing else is to be found. A search hidden in
 * the free pause, before the next showing, is not seen: so "had" is at most
 * a little too kind, "not had" is meant to be sure. So the pause may hold what is
 * no search (reading the page, seeing which algorithm it is), showing the pair
 * that is turned now is not an end of looking, and of two shown at once
 * nothing is said when it was the first that went in.
 *
 * Pure.
 */

import { type Frame, type State, applyMove, checks, view } from "@wodzik/cubecore/core";
import { type PairSlot, type Span, type Turn, moveOf, rotatedIn } from "./turns";
import type { Verdict } from "./judge";
import { TRIES } from "./steps";
import { crossTurns } from "./wayOut";

/** Which slot a quarter turn lifts (letters with the cross down). */
export const LIFTS: Readonly<Record<string, PairSlot>> = { R: "FR", "F'": "FR", "R'": "BR", B: "BR", "L'": "FL", F: "FL", L: "BL", "B'": "BL" };
/** There and back; slower, it is somebody thinking with a turn half made. */
export const LIFT_MS = 1500;
/** Where only turning is left, this much more than an own turn is looking again. A rule of thumb. */
export const AGAIN_MS = 1500;

/** `at`: after so many of the turns kept. `ms`: when it was back down, on the clock of the turns. */
export interface Shown {
  at: number;
  slot: PairSlot;
  ms: number;
}
const inverse = (m: string) => (m.endsWith("'") ? m[0] : `${m[0]}'`);

/**
 * Takes the showing out of the turns. Only between pairs: inside one a turn
 * taken back is what it always was. A slot that is done lifted by mistake
 * shows nothing, and is no turn of the F2L either.
 */
export function withoutShowing<T extends { move: string; relativeMs: number }>(moves: readonly T[], start: State, frame: Frame): { moves: T[]; kept: number[]; shown: Shown[] } {
  const seen = crossTurns(frame, moves);
  const kept: number[] = [];
  const shown: Shown[] = [];
  let v = view(start, frame);
  let had = checks.solvedPairs(v).length;
  /** What was turned since the last pair went in, less what was taken back: only the top, and it is still between two. */
  let open: string[] = [];
  const between = () => open.every((m) => m[0] === "U");
  for (let i = 0; i < moves.length; i++) {
    const slot = LIFTS[seen[i]];
    if (slot && between() && seen[i + 1] === inverse(seen[i]) && moves[i + 1].relativeMs - moves[i].relativeMs <= LIFT_MS) {
      i++;
      if (!checks.pairSolved(v, slot)) shown.push({ at: kept.length, slot, ms: moves[i].relativeMs });
      continue;
    }
    kept.push(i);
    v = applyMove(v, moveOf(seen[i]));
    if (open.at(-1) === inverse(seen[i])) open.pop();
    else open.push(seen[i]);
    const now = checks.crossSolved(v) ? checks.solvedPairs(v).length : 0;
    if (now > had) {
      had = now;
      open = [];
    }
  }
  return { moves: kept.map((i) => moves[i]), kept, shown };
}

/** Two sets in which it was asked for and never done: it is not asked for any more. */
export const UNUSED = 2 * TRIES;
/** `tries`: newest first; `shown` is there, if empty, where it was asked for. */
export function neverShows(tries: readonly { shown?: readonly unknown[] }[]): boolean {
  const asked = tries.filter((t) => t.shown).slice(0, UNUSED);
  return asked.length === UNUSED && asked.every((t) => !t.shown!.length);
}

export interface Evidence {
  slot: PairSlot;
  /** The place in the order it was meant for: 2, 3, 4. */
  pair: number;
  had: boolean;
  /** Not had: another one went in, it was looked for again, help was asked for. */
  why: "other" | "again" | "asked" | null;
  /** What went in instead. */
  took: PairSlot | null;
}
export interface EvidenceInput {
  turns: readonly Turn[];
  /** The pairs in order (f2lPatterns/read). */
  pairs: readonly { slots: readonly PairSlot[]; first: number; last: number }[];
  shown: readonly Shown[];
  askedAt?: readonly number[];
  rotations?: readonly Span[];
  /** ms between two turns of this solver. */
  ownMs: number;
}
export function evidence({ turns, pairs, shown, askedAt = [], rotations = [], ownMs }: EvidenceInput): Evidence[] {
  /** Raw turns made when pair k was in. */
  const end = (k: number) => (k < 0 ? 0 : turns[pairs[k].last].last + 1);
  /** What was shown while pair k was next, other than that one itself. */
  const during = (k: number) => shown.filter((s) => s.at >= end(k - 1) && s.at < end(k) && !pairs[k].slots.includes(s.slot));
  const out: Evidence[] = [];
  let n = 1;
  pairs.forEach((p, k) => {
    n += p.slots.length;
    const next = pairs[k + 1];
    if (!next) return;
    const last = k + 2 === pairs.length;
    const said = during(k);
    // the last word counts
    const s = said.at(-1);
    // the last one needs no showing: which it is is plain, only having found it counts
    const slot = s?.slot ?? (last && shown.length && next.slots.length === 1 ? next.slots[0] : null);
    if (!slot) return;
    const e = { slot, pair: n };
    // shown as well, and then another one: a second thought, or the wrong way round. Nobody knows which was meant
    if (!next.slots.includes(slot) && said.some((x) => next.slots.includes(x.slot))) return;
    if (!next.slots.includes(slot)) return out.push({ ...e, had: false, why: "other", took: next.slots[0] });
    if (askedAt.some((a) => a >= end(k) && a < end(k + 1))) return out.push({ ...e, had: false, why: "asked", took: null });
    // from where on nothing was left but to turn it
    let from = 0;
    let to = 0;
    const after = during(k + 1).at(-1);
    if (last) {
      from = turns[p.last].to;
      // shown once more: found by then
      to = Math.min(turns[next.first].from, shown.find((x) => x.at >= end(k))?.ms ?? Infinity);
    } else if (after) {
      from = after.ms;
      to = turns.find((t) => t.last >= after.at)!.from;
    }
    const wait = to - from - ownMs - rotatedIn(rotations, from, to);
    const again = wait > AGAIN_MS;
    out.push({ ...e, had: !again, why: again ? "again" : null, took: null });
  });
  return out;
}
/** The next pair was had: most of the times it was asked for. Two in three, for one slip is no sign. */
export const mostHad = (es: readonly Evidence[]) => es.filter((e) => e.had).length * 2 > es.length;
/** What "Find first" asks for while pairs are shown: a try without the next pair is not passed, however well it was turned. */
export const withNext = (v: Verdict, es: readonly Evidence[]): Verdict => (v.passed && es.length && !mostHad(es) ? { ...v, passed: false, why: "next" } : v);
export const hadOf = (es: readonly Evidence[]) => ({ had: es.filter((e) => e.had).length, n: es.length });
