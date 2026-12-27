/**
 * One F2L read turn by turn: the pairs in the order they went in, what a good
 * solution of each takes from where it began, and the moments in which turns
 * achieved nothing. A solver who does not see the next pair either stops or
 * turns something; the drill used to see only the first.
 *
 * What counts, and only that (the texts say it the same way):
 *
 *   to-and-fro  turns of the top that take each other back (U … U')
 *   undone      turns after which the cross and the pairs are where they were,
 *               but for the top (R U R' … R U' R')
 *   detour      the slots are closed again, and the pair is no closer than
 *               before, several turns over: they only made another case. `began`: the
 *               pair that had become ready by then instead
 *   wrong       a pair in the wrong slot, the wrong way round, or taken out
 *               again (insights/pairMistakes)
 *
 * Real solutions turn the top, open a slot and close it, and take finished
 * pairs out for a moment. So nothing counts in a pair that took hardly more
 * turns than a good solution (SPARE), an algorithm of the solver's sets is never one
 * (`known`), turning the top one too far and back is not (WASTE), nor is
 * a slip taken back at once (SLIP_MS). Measured in read.test.ts.
 *
 * What the app teaches is never held against anybody (lookahead/advice.test.ts):
 * the ways it lists count as `known` always, and one of them is read to its
 * end. R U2 R2 U' R2 U' R' has the pair in at its fifth turn already when the
 * slot beside it is empty; what follows is the rest of the algorithm, not
 * three turns for nothing at the next pair.
 *
 * Pure. Slots and letters with the cross down.
 */

import { FRAMES, type Frame, type State, applyMove, checks, unreframe, view } from "@wodzik/cubecore/core";
import { pairText } from "../insights/f2lAlgs";
import { heldLetter } from "../insights/held";
import { detectPairMistakes, slotContents } from "../insights/pairMistakes";
import { SETTLE_MS } from "../insights/types";
import { type PairSlot, STOP_BEATS, type TimedMove, type Turn, type Unit, filledAt, moveOf, turnsOf, unitsOf, viewsOf } from "../lookahead/turns";
import { heldSlot, heldTokens } from "./held";
import { type Good, goodSolution, isListed } from "./good";

/** Turns over a good solution before a pair can hold turns that achieved nothing … */
export const SPARE = 2;
/** … before a pair can have been put in wrong … */
export const SPARE_WRONG = 3;
/**
 * … and before a closed slot without progress is a detour. A solution of your
 * own that is a trigger too long is a habit (patterns.ts, weak cases), not
 * being lost: the drill must not fail it.
 */
export const SPARE_DETOUR = 5;
/** Turns of the top beyond what their sum needs: one is an overshoot. */
export const WASTE = 2;
/** A turn taken back within this is a slip of the hand. */
export const SLIP_MS = 250;
/** … and on a fast beat within this much of one: turned on the beat, it is no slip. */
const SLIP_BEATS = 0.6;
/** Fewer turns than this make no detour. */
const DETOUR_TURNS = 3;
/** A pair this few turns from done is ready … */
const READY = 4;
/** … if it was at least this much further away before. */
const NEARER = 3;

export type LostKind = "to-and-fro" | "undone" | "detour" | "wrong";
export interface Lost {
  kind: LostKind;
  /** Index of the pair in `pairs`. */
  pair: number;
  /** Its turns, first and last, in `turns`. */
  from: number;
  to: number;
  /** Turns it cost. */
  turns: number;
  wrong?: "slot" | "twisted" | "broken";
  /** The pair it is about: the one that went in wrong, or was taken out. */
  slot: PairSlot;
  began?: PairSlot;
}
export interface ReadPair extends Unit {
  /** How many of the four were in before it, and one. */
  n: number;
  /** From its first turn; null: two pairs at once, or no way known. */
  good: Good | null;
  used: number;
  /** Turns taken: the letters with the cross down. */
  tokens: string[];
}
export interface ReadF2l {
  turns: Turn[];
  /** After each quarter turn (0: the start). */
  views: State[];
  pairs: ReadPair[];
  lost: Lost[];
}

const quartersOf = (t: Turn) => (t.quarters === 2 ? 2 : t.move.endsWith("2") ? 2 : t.move.endsWith("'") ? 3 : 1);

/** Where the cross and the four pairs are, whatever way the top is turned. */
function f2lKey(v: State): string {
  let best = "";
  let s = v;
  for (let k = 0; k < 4; k++) {
    if (k) s = applyMove(s, moveOf("U"));
    const c = pieceKey(s);
    if (!best || c < best) best = c;
  }
  return best;
}
let cubies: { facelets: number[] }[] | null = null;
function pieceKey(v: State): string {
  if (!cubies) {
    const cs = checks.cubiesWhere((p) => p.filter((x) => x !== 0).length >= 2);
    cubies = cs.map((c) => ({ facelets: (["U", "D", "F", "B", "L", "R"] as const).map((f) => checks.faceletOn(c, f)).filter((x): x is number => x !== undefined) }));
  }
  const top = checks.topColor(v);
  // a last-layer piece shows the top's colour somewhere: which one it is does not matter here
  let out = "";
  for (const c of cubies) {
    const cols = c.facelets.map((f) => Math.floor(v[f] / 9));
    out += cols.includes(top) ? "..." : cols.join("");
  }
  return out;
}

/** One of the algorithms, turned as it stands: with turns in it that cancel it is not. */
function isKnown(known: ReadonlySet<string>, tokens: readonly string[]): boolean {
  let a = 0;
  let b = tokens.length;
  while (a < b && tokens[a][0] === "U") a++;
  while (b > a && tokens[b - 1][0] === "U") b--;
  const text = pairText(tokens);
  return text !== "" && text.split(" ").length === b - a && (isListed(text) || known.has(text));
}
const NONE: ReadonlySet<string> = new Set();

/** Longer than any way for a pair, in quarter turns. */
const LONGEST = 24;
/** The way recommended for one of these pairs, however the cube is held: worked out only where a pair came in by itself on the way. */
function isRecommended(v: State, slots: readonly PairSlot[], frame: Frame, tokens: readonly string[]): boolean {
  const text = tokens.join(" ");
  return FRAMES.some((held) => {
    if (held.face.D !== frame.face.D) return false;
    const seen = held === frame ? v : view(unreframe(v, frame), held);
    return slots.some((s) => {
      const good = goodSolution(seen, heldSlot(s, frame, held)!);
      return good !== null && heldTokens(good.tokens, held, frame).join(" ") === text;
    });
  });
}
/**
 * When each pair was in. As `filledAt` has it, but an algorithm is one thing:
 * its pair is in at its end, also if it stood there for a moment before; a
 * finished pair it takes out and puts back was in all the time; and a pair
 * that falls into place in the middle of it was not solved for itself.
 */
function filledWith(views: readonly State[], moves: readonly TimedMove[], letters: readonly string[], frame: Frame, beat: number, known: ReadonlySet<string>): Map<PairSlot, number> {
  const inHalf = (i: number) => moves[i - 1]?.move === moves[i]?.move;
  const plain = filledAt(views, inHalf);
  /** The pairs in at every moment the cross stood. */
  const at = views.map((v) => (checks.crossSolved(v) ? (checks.solvedPairs(v) as PairSlot[]) : null));
  const filled = new Map<PairSlot, number>();
  /** Moments inside an algorithm. */
  const inside = new Set<number>();
  /** The turns between two moments. Two quarters with a missed beat between them are two (`turnsOf`), and then it was no algorithm. */
  const missed = (i: number) => moves[i].relativeMs - moves[i - 1].relativeMs > beat * STOP_BEATS;
  const turned = (a: number, b: number) => {
    const out: string[] = [];
    for (let i = a; i < b; i++) {
      if (i > a && out.at(-1) === letters[i] && !missed(i)) out[out.length - 1] = `${letters[i][0]}2`;
      else out.push(letters[i]);
    }
    return out;
  };
  let start = 0;
  for (let end = 1; end < views.length; end++) {
    const [had, now] = [at[start], at[end]];
    // (a turn of the top after it is the next pair's)
    if (!had || !now || letters[end - 1][0] === "U" || end - start > LONGEST || !had.every((s) => now.includes(s))) continue;
    const fresh = now.filter((s) => !had.includes(s));
    if (!fresh.length) continue;
    const algorithm = (a: number, b: number) => {
      const tokens = turned(a, b);
      return isKnown(known, tokens) || isRecommended(views[a], fresh, frame, tokens);
    };
    // stopped in the middle of a half turn, and no beat missed there: does the algorithm go on?
    if (inHalf(end) && !missed(end) && at.some((later, i) => i > end + 1 && i <= start + LONGEST && !inHalf(i) && later?.length === now.length && now.every((s) => later.includes(s)) && letters[i - 1][0] !== "U" && algorithm(start, i))) continue;
    const byItself = (i: number) => at[i]!.some((s) => fresh.includes(s));
    let from = start;
    if (!algorithm(start, end)) {
      // or it was put behind other turns (also in the middle of a half turn: L' U2 L2 U L' is a piece taken out, and L U L')
      do from++;
      while (from < end && !(at[from] && (byItself(from) || algorithm(from, end))));
      if (from === end || byItself(from)) continue;
    }
    for (const s of fresh) filled.set(s, end);
    for (let i = from + 1; i < end; i++) inside.add(i);
    start = end;
  }
  for (const [slot, i] of plain) {
    const mine = filled.get(slot);
    // taken out again later, and not by an algorithm: in is when it stays in
    if (!i || mine === undefined || at.some((now, k) => k > mine && now && !inHalf(k) && !inside.has(k) && !now.includes(slot))) filled.set(slot, i);
  }
  return filled;
}

/** `known`: the solver's algorithms (insights/f2lAlgs pairText). `beat`: ms a turn has. Timed solves: about what one takes at full speed. */
export function readF2l(input: { start: State; frame: Frame; moves: readonly TimedMove[]; beat: number; known?: ReadonlySet<string>; slipMs?: number }): ReadF2l {
  const { frame, moves, beat, slipMs = Math.min(SLIP_MS, beat * SLIP_BEATS) } = input;
  const views = viewsOf(input.start, frame, moves);
  const known = input.known ?? NONE;
  const plain = filledAt(views, (i) => moves[i - 1]?.move === moves[i]?.move);
  const letters = moves.map((m) => heldLetter(frame, m.move));
  const filled = filledWith(views, moves, letters, frame, beat, known);
  const longer = [...filled].some(([s, at]) => at !== plain.get(s));
  const turns = turnsOf(moves, beat, new Set(filled.values()));
  const after = (i: number) => views[i < 0 ? 0 : turns[i].last + 1];
  const top = frame.face.U;
  const letter = (t: Turn) => heldLetter(frame, t.quarters === 2 ? `${t.move[0]}2` : t.move);

  const units = unitsOf(views, turns, longer ? filled : undefined);
  // by what was filled, not by what is in at that moment: a finished pair may just be out
  const from = 4 - units.reduce((a, u) => a + u.slots.length, 0);
  const number = (u: Unit) => units.slice(0, units.indexOf(u)).reduce((a, o) => a + o.slots.length, from) + 1;
  const pairs = units.map((u): ReadPair => {
    const before = after(u.first - 1);
    const tokens = turns.slice(u.first, u.last + 1).map(letter);
    return { ...u, n: number(u), good: u.slots.length === 1 ? goodSolution(before, u.slots[0]) : null, used: tokens.length, tokens };
  });

  const lost: Lost[] = [];
  /** Longest first where two are about the same turns. */
  const add = (l: Lost) => {
    // R U R' R U' R': the last turn taken back, then the one before … is one thing, all of it
    const inside = lost.filter((o) => l.kind === "undone" && o.kind === "undone" && o.pair === l.pair && l.from <= o.from && o.to <= l.to);
    for (const o of inside) lost.splice(lost.indexOf(o), 1);
    if (!lost.some((o) => o.from <= l.to && l.from <= o.to)) lost.push(l);
  };

  // a pair in wrong: looked for in quarter turns, once for the whole F2L. A gap is long when a beat was missed.
  let wrong: ReturnType<typeof detectPairMistakes> = [];
  const over = pairs.map((p) => (p.good ? p.used - p.good.turns : 0));
  if (over.some((x) => x >= SPARE_WRONG)) {
    const scale = Math.min(1, SETTLE_MS / (beat * STOP_BEATS));
    const last = turns[pairs.at(-1)!.last].last;
    try {
      wrong = detectPairMistakes(
        (i) => views[i],
        (i) => heldLetter(frame, moves[i].move),
        (i) => (i <= 0 || i >= moves.length ? 0 : (moves[i].relativeMs - moves[i - 1].relativeMs) * scale),
        0,
        last,
        pairs.map((p) => turns[p.last].last)
      );
    } catch {
      wrong = [];
    }
  }

  pairs.forEach((p, k) => {
    const spare = over[k];
    if (spare < SPARE) return;
    const cap = (n: number) => Math.min(n, spare);
    // from the first closed slot on after which only a known algorithm was turned, there is nothing to find
    let end0 = p.last;
    for (let i = p.first - 1; i < p.last; i++) {
      // begun by taking the last turn back: R U R' R U' R' … is no algorithm put behind another
      const [turned, next] = [p.tokens[i - p.first], p.tokens[i + 1 - p.first]];
      if (turned && next && turned[0] === next[0] && (quartersOf(turns[i]) + quartersOf(turns[i + 1])) % 4 === 0) continue;
      const rest = p.tokens.slice(i + 1 - p.first);
      const half = turns[i + 1].quarters === 2 && checks.crossSolved(views[turns[i + 1].last]) ? [rest[0][0] + letters[turns[i + 1].last].slice(1), ...rest.slice(1)] : null;
      if ((checks.crossSolved(after(i)) && isKnown(known, rest)) || (half && isKnown(known, half))) {
        end0 = i;
        break;
      }
    }

    for (const w of spare >= SPARE_WRONG ? wrong : []) {
      const from = turns.findIndex((t) => t.last >= w.fromMove);
      const to = turns.findIndex((t) => t.last >= w.toMove);
      if (to < p.first || to > end0 || to <= from) continue;
      // both pieces home for a moment and not solved is on the way of many own solutions: only when it was looked at
      if (w.kind === "twisted" && !turns.slice(from + 1, to + 1).some((t, i) => t.from - turns[from + i].to > beat * STOP_BEATS)) continue;
      add({ kind: "wrong", pair: k, from: Math.max(from, p.first), to, turns: cap(to - Math.max(from, p.first) + 1), wrong: w.kind === "misslot" ? "slot" : w.kind === "twisted" ? "twisted" : "broken", slot: w.pair });
    }

    // back where it was
    const keys = new Map<string, number>();
    for (let i = p.first - 1; i <= end0 && i < p.last; ) {
      const key = f2lKey(after(i));
      const seen = keys.get(key);
      const sides = seen === undefined ? 0 : turns.slice(seen + 1, i + 1).filter((t) => t.move[0] !== top).length;
      if (seen !== undefined && sides > 0) {
        const slip = i - seen === 2 && turns[i].from - turns[i - 1].to < slipMs;
        if (!slip) add({ kind: "undone", pair: k, from: seen + 1, to: i, turns: cap(i - seen), slot: p.slots[0] });
      }
      // the last time it was so, so that turns of the top alone are no part of it
      keys.set(key, i);
      i++;
    }

    // the slots closed again, and no nearer
    let best = p.good!.turns;
    let since = p.first - 1;
    let end: number | null = null;
    const costAt = (i: number, slot: PairSlot) => goodSolution(after(i), slot)?.turns ?? null;
    const keep = checks.solvedPairs(after(p.first - 1));
    const detour = () => {
      if (end === null || end - since < DETOUR_TURNS) return;
      const at = end;
      const began = checks.SLOTS.find((q) => {
        if (q === p.slots[0] || keep.includes(q)) return false;
        const [was, now] = [costAt(since, q), costAt(at, q)];
        return was !== null && now !== null && now <= READY && was - now >= NEARER;
      });
      add({ kind: "detour", pair: k, from: since + 1, to: end, turns: cap(end - since), slot: p.slots[0], ...(began ? { began } : {}) });
    };
    for (let i = p.first; spare >= SPARE_DETOUR && i <= end0 && i < p.last; i++) {
      if (turns[i].move[0] === top) continue;
      const v = after(i);
      if (!checks.crossSolved(v) || !keep.every((s) => checks.pairSolved(v, s))) continue;
      const cost = costAt(i, p.slots[0]);
      if (cost === null) continue;
      if (cost < best) {
        detour();
        best = cost;
        since = i;
        end = null;
      } else end = i;
    }
    detour();

    // the top to and fro
    for (let i = p.first; i <= p.last; ) {
      if (turns[i].move[0] !== top) {
        i++;
        continue;
      }
      let j = i;
      const run: Turn[] = [];
      for (; j <= p.last && turns[j].move[0] === top; j++) {
        const prev = run.at(-1);
        // a slip and its correction are no turns at all
        if (prev && turns[j].from - prev.to < slipMs && (quartersOf(prev) + quartersOf(turns[j])) % 4 === 0) run.pop();
        else run.push(turns[j]);
      }
      const waste = run.length - (run.reduce((a, t) => a + quartersOf(t), 0) % 4 ? 1 : 0);
      if (waste >= WASTE) add({ kind: "to-and-fro", pair: k, from: i, to: j - 1, turns: cap(waste), slot: p.slots[0] });
      i = j;
    }
  });
  lost.sort((a, b) => a.from - b.from);
  return { turns, views, pairs, lost };
}

/** For a record of where the pieces were: which slot (or the top) the pair's corner and edge were in. */
export function piecesOf(v: State, slot: PairSlot): { corner: PairSlot | null; edge: PairSlot | null } {
  const c = slotContents(v);
  return { corner: checks.SLOTS.find((s) => c[s].corner === slot) ?? null, edge: checks.SLOTS.find((s) => c[s].edge === slot) ?? null };
}
