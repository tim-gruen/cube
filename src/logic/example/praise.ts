/**
 * What went well, and why: the measures the moments are chosen by, the other
 * way round. A solve is only praised for what was rare for this solver (among
 * the best tenth of the newest ones) and good by itself, and only when
 * something was different from usual that explains it. So it comes now and
 * then, and never as a pat on the back.
 *
 * Why say it: what was different is what can be repeated. That this makes
 * anyone faster is a rule of thumb.
 *
 * Pure.
 */

import { type Frame, checks, view } from "@wodzik/cubecore/core";
import { SLOT_WORDS, heldSlot } from "../f2lPatterns/held";
import { FREE_BEAT_MS, read } from "../f2lPatterns/rows";
import { onTop, pairAt } from "../f2lPatterns/where";
import { heldLetter } from "../insights/held";
import { gapAfter, rotatedIn, turnsOf } from "../lookahead/turns";
import { pieceJourney } from "./crossStops";
import { type SolveParts, type Stop, cap } from "./stops";

export interface Measures {
  /** The longest gap between two turns of the F2L, turning the whole cube included. */
  longestMs: number;
  f2lMs: number;
  turns: number;
  /** The usual time from one turn to the next inside the pairs. */
  beatMs: number;
  /** Gaps in which the whole cube was turned; null: not known. */
  rotations: number | null;
  /** Of the three later pairs, how many had both pieces on top when the pair before them began. */
  ready: number;
  /** From the cross to the first pair, and the longest gap inside the cross; null: not known. */
  firstMs: number | null;
  crossStopMs: number;
}

const median = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

/** Null: no F2L of four pairs one after the other. */
export function measure(s: SolveParts): Measures | null {
  const { turns, views, pairs } = read(s.f2l);
  if (pairs.length !== 4 || turns.length < 12 || !checks.f2lSolved(views.at(-1)!)) return null;
  const gaps = turns.slice(1).map((t, i) => t.from - turns[i].to);
  const within = pairs.flatMap((p) => gaps.slice(p.first, p.last));
  const cross = turnsOf(s.cross, FREE_BEAT_MS);
  const known = s.f2l.grip(0) !== null;
  return {
    longestMs: Math.max(...gaps),
    f2lMs: turns.at(-1)!.to - (s.f2l.crossMs ?? turns[0].from),
    turns: turns.length,
    beatMs: median(within),
    rotations: known ? gaps.filter((_, i) => gapAfter(turns, i, FREE_BEAT_MS, s.f2l.rotations).rotationMs > 0).length : null,
    ready: pairs.slice(1).filter((p, k) => {
      const from = pairs[k].first;
      const at = pairAt(views[from > 0 ? turns[from - 1].last + 1 : 0], p.slots[0]);
      return at && onTop(at);
    }).length,
    firstMs: s.f2l.crossMs === null || !cross.length ? null : turns[0].from - s.f2l.crossMs - rotatedIn(s.f2l.rotations, s.f2l.crossMs, turns[0].from),
    crossStopMs: Math.max(0, ...cross.slice(1).map((t, i) => t.from - cross[i].to)),
  };
}

/** Fewer solves than this say nothing about what is usual. */
export const FEWEST = 12;
const BEST = 0.1;
/** Good by itself, whatever is usual. */
const NO_STOP_MS = 600;
const FIRST_AT_ONCE_MS = 500;
/** So many turns of the cross that leave a piece where it is: time to find it. */
const WATCHED_TURNS = 2;

/** Up to a full tenth of a second, so that "no stop over" stays true. */
const under = (ms: number) => `${(Math.ceil(ms / 100) / 10).toFixed(1)} s`;

/** `others`: the newest solves without this one. Null: nothing rare in it, or nothing to say why. */
export function praiseOf(s: SolveParts, others: readonly Measures[]): Stop | null {
  const m = others.length >= FEWEST ? measure(s) : null;
  if (!m) return null;
  const usual = (of: (x: Measures) => number | null) => {
    const xs = others.flatMap((x) => of(x) ?? []);
    return xs.length >= FEWEST ? median(xs) : null;
  };
  /** At most a tenth of the others were as good. */
  const rare = (own: number, of: (x: Measures) => number | null) => others.filter((x) => (of(x) ?? Infinity) <= own).length <= BEST * others.length;
  const raw = s.f2l;
  const { pairs } = read(raw);

  if (m.longestMs <= NO_STOP_MS && rare(m.longestMs, (x) => x.longestMs) && m.f2lMs < (usual((x) => x.f2lMs) ?? 0)) {
    const why: string[] = [];
    const [beat, rotations, count, ready] = [usual((x) => x.beatMs), usual((x) => x.rotations), usual((x) => x.turns), usual((x) => x.ready)];
    if (beat && m.beatMs >= beat * 1.1) why.push("You turned a little slower than usual inside the pairs, and that left time to look. The F2L was still faster");
    if (rotations && m.rotations === 0) why.push(`You never turned the whole cube, usually you do it ${rotations === 1 ? "once" : rotations === 2 ? "twice" : `${rotations} times`}`);
    if (ready !== null && m.ready === 3 && ready < 3) why.push("Each time you took a pair whose two pieces had been on top since you began the pair before it");
    if (count && m.turns <= count - 5) why.push(`It took ${m.turns} turns, usually you need ${count}`);
    if (why.length) {
      let at = 0;
      return {
        kind: "good",
        n: 4,
        ms: 0,
        title: `This F2L had no stop over ${under(m.longestMs)}.`,
        text: `${why.slice(0, 2).join(". ")}.`,
        frameId: raw.frame.id,
        state: raw.start,
        show: {
          label: "Your F2L",
          tokens: pairs.flatMap((p) => p.tokens),
          watch: null,
          steps: pairs.map((p) => ({ from: at, to: (at += p.tokens.length), label: `${cap(SLOT_WORDS[p.slots[0]])} pair` })),
        },
        own: null,
      };
    }
  }

  const p = pairs[0];
  if (m.firstMs !== null && m.firstMs <= FIRST_AT_ONCE_MS && m.crossStopMs <= NO_STOP_MS && p.slots.length === 1 && rare(m.firstMs, (x) => x.firstMs)) {
    const frame: Frame = s.crossGrip?.face.D === raw.frame.face.D ? s.crossGrip! : raw.frame;
    const tokens = turnsOf(s.cross, FREE_BEAT_MS).map((t) => heldLetter(frame, t.quarters === 2 ? `${t.move[0]}2` : t.move));
    const slot = heldSlot(p.slots[0], raw.frame, frame);
    const went = slot && pieceJourney(s.scrambled, tokens, slot, frame);
    // what the last turns brought there nobody watched
    if (went && went.still >= WATCHED_TURNS)
      return {
        kind: "good",
        n: 1,
        ms: 0,
        title: `The first pair came ${under(m.firstMs)} after the cross.`,
        text: `${went.text} That is time to find it.`,
        frameId: frame.id,
        state: s.scrambled,
        show: { label: "Your cross", tokens, watch: slot },
        own: null,
      };
  }
  return null;
}
