/**
 * A try of the first two steps, judged. There is no beat to measure by, so
 * the measure is the solver's own turning in this try (the middle gap inside
 * its pairs, at most a second): turning slowly is what is asked for, and may
 * not be mistaken for stopping.
 *
 *   find   looking between two pairs is free. It fails on a stop INSIDE a pair
 *          (INSIDE_MS more than an own turn; the pair begins with its first
 *          turn, also one of the top: turning it to look is not finding
 *          first), and on turns that achieved nothing.
 *   two    judged are the changes from the first pair to the second and from
 *          the third to the last: CHANGE_MS beyond an own turn at most, and
 *          again no turns for nothing. A stop inside a pair is drawn, no more.
 *          Whoever does not use the look after the second pair and turns three
 *          in one go has it before the last: that is more, not less.
 *
 * Whether somebody really found the next pair the cube cannot see. It sees
 * what follows when they did not. So the texts never say "you did not look".
 *
 * Asked for the next pair (asked.ts): not passed, whatever the turns were.
 *
 * Pure.
 */

import { readF2l } from "../f2lPatterns/read";
import { type LostMoment, type PairGap, type TryInput, type Verdict, askedPairs, gripsOf, momentsOf } from "./judge";
import { type Span, gapAfter, gapBefore } from "./turns";
import type { Step } from "./steps";

export const INSIDE_MS = 600;
export const CHANGE_MS = 400;
/** An own turn is taken as this long, whatever the try says. */
const FASTEST_MS = 150;
const SLOWEST_MS = 1000;

export interface FreeInput extends Pick<TryInput, "start" | "frame" | "moves" | "rotations" | "gripAt" | "known"> {
  step: Exclude<Step, "beat">;
  /** After so many moves help was asked for. */
  askedAt?: readonly number[];
}

const median = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
/** ms between two turns inside this try's pairs. */
export function ownTurnMs(input: Pick<FreeInput, "start" | "frame" | "moves" | "known">): number {
  const { turns, pairs } = readF2l({ ...input, beat: SLOWEST_MS / 2 });
  const inside = pairs.flatMap((p) => turns.slice(p.first + 1, p.last + 1).map((t, i) => t.from - turns[p.first + i].to));
  return Math.min(SLOWEST_MS, Math.max(FASTEST_MS, median(inside) ?? SLOWEST_MS / 2));
}

export function judgeFree(input: FreeInput): Verdict {
  const beat = ownTurnMs(input);
  const rotations: readonly Span[] = input.rotations ?? [];
  const read = readF2l({ start: input.start, frame: input.frame, moves: input.moves, beat, known: input.known });
  const { turns, pairs: units } = read;
  const top = input.frame.face.U;
  const t0 = turns[0]?.from ?? 0;
  const grips = gripsOf(input);
  const number: number[] = [];
  units.reduce((n, u) => (number.push(n), n + u.slots.length), 1);

  const looks: Verdict["looks"] = [];
  const gaps: PairGap[] = [];
  const inside: Verdict["inside"] = [];
  /** Pairs since the last look: after two of them it is free again, also when one turn put both in. */
  let sinceLook = units[0]?.slots.length ?? 0;
  /** A look that was free and not taken. */
  let saved = false;
  units.forEach((u, k) => {
    if (k > 0) {
      const change = gapBefore(turns, u, top, beat, rotations);
      const free = input.step !== "two" || sinceLook >= 2;
      const judged = !free && !(saved && change.waitMs > CHANGE_MS);
      saved = free ? change.waitMs <= CHANGE_MS : saved && judged;
      sinceLook = (judged ? sinceLook : 0) + u.slots.length;
      const g = judged ? change : gapAfter(turns, u.first - 1, beat, rotations);
      const fromMs = turns[g.at].to - t0;
      gaps.push({ pair: number[k], fromMs, waitMs: g.waitMs, rotationMs: g.rotationMs, stop: judged && g.waitMs > CHANGE_MS, ...grips.pieces(turns[g.at].last + 1, u.slots[0]) });
      if (!judged) looks.push({ fromMs, toMs: turns[g.at + 1].from - t0 });
    }
    const change = gaps.at(-1);
    for (let i = u.first; i < u.last; i++) {
      const { waitMs } = gapAfter(turns, i, beat, rotations);
      const fromMs = turns[i].to - t0;
      // the change itself, after a turn of the top made while looking
      if (waitMs <= INSIDE_MS || (change?.stop && change.fromMs === fromMs)) continue;
      inside.push({ fromMs, waitMs, pair: number[k], before: turns.slice(u.first, i + 1).every((t) => t.move[0] === top) });
    }
  });
  const lost: LostMoment[] = momentsOf(read, number, input.frame, grips.at, t0);
  const asked = askedPairs(read, number, input.askedAt);

  const stops = gaps.filter((g) => g.stop);
  const worst = stops.reduce<PairGap | null>((a, g) => (!a || g.waitMs > a.waitMs ? g : a), null);
  const why = asked.length ? "asked" : stops.length ? "stop" : lost.length ? "lost" : input.step === "find" && inside.length ? "inside" : null;
  const looked = looks.reduce((a, l) => a + l.toMs - l.fromMs, 0);
  return {
    frame: input.frame,
    passed: why === null,
    why,
    timeMs: (turns.at(-1)?.to ?? 0) - t0 - looked,
    limitMs: null,
    turns: turns.length,
    needed: units.length && units.every((u) => u.good) ? units.reduce((a, u) => a + u.good!.turns, 0) : null,
    lost,
    gaps,
    worst,
    pairs: units.map((u) => ({ slots: u.slots, fromMs: turns[u.first].from - t0, toMs: turns[u.last].to - t0 })),
    inside,
    looks,
    asked,
  };
}
