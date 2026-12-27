/**
 * The turns of the cube cut into repetitions of a sequence, with nothing to
 * press and no position to go back to: a repetition begins with the first turn
 * of the sequence and ends with its last, wherever the cube is by then.
 *
 * What a cube without finger sensors can tell of one repetition: when each turn
 * was finished, a wrong turn, and a turn that went too far (the same side once
 * more and straight back). After a wrong turn nothing has to be undone: the
 * next first turn begins again. Only one right turn before it is no try at all,
 * it is a hand on its way back.
 *
 * How the cube is held is found from the turns (algDrill/hold), so any side may
 * be in front.
 *
 * Turns that arrive in one Bluetooth packet have no times of their own. Such a
 * repetition is `blind`: it counts for nothing, neither good nor bad.
 *
 * Pure (a small state machine).
 */

import type { Frame } from "@wodzik/cubecore/core";
import { followHold, heldMove } from "../algDrill/hold";

/** Turns closer than this came in one packet (as logic/turnSpeed). */
const PACKET_MS = 15;
/** Longer without a turn: put down, thought about something. Not a repetition any more. */
export const GIVEN_UP_MS = 2500;

export interface Rep {
  /** When each turn was finished, ms; after a slip only those before it. */
  times: number[];
  /** From each turn to the next. */
  gaps: number[];
  /** Half turns: from the first quarter to the second, by turn. */
  inner: (number | null)[];
  /** The turn that was due when a wrong one came. */
  slip: number | null;
  /** The turn that went too far and came back. */
  over: number | null;
  blind: boolean;
}

interface Turn {
  face: string;
  /** Quarters: 1, -1; 2: either way. */
  by: number;
}
const turnOf = (token: string): Turn => ({ face: token[0], by: token.includes("2") ? 2 : token.includes("'") ? -1 : 1 });
const OPPOSITE: Record<string, string> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };

/** Another front side has to explain this many turns once the present one has carried a repetition. */
const TURNS_TO_DOUBT = 3;
/** Turns remembered for that. */
const RECENT = 12;

export class Repeater {
  private turns: Turn[];
  private i = 0;
  private half: { by: number; at: number } | null = null;
  /** A turn too many, waiting to be taken back. */
  private extra: { by: number; at: number } | null = null;
  private times: number[] = [];
  private inner: (number | null)[] = [];
  private over: number | null = null;
  private lastAt = -Infinity;
  private blind = false;
  /** Since the last repetition done, as the cube reports them. */
  private recent: { move: string; at: number }[] = [];
  private misses = 0;
  private proved = false;

  constructor(
    readonly tokens: readonly string[],
    public frame: Frame
  ) {
    this.turns = tokens.map(turnOf);
  }

  /** The repetition going on, so far. */
  get going(): Pick<Rep, "times" | "inner"> {
    return { times: [...this.times], inner: [...this.inner] };
  }

  private clear(): void {
    this.turns = this.tokens.map(turnOf);
    this.i = 0;
    this.half = this.extra = null;
    this.times = [];
    this.inner = [];
    this.over = null;
    this.blind = false;
  }
  private end(slip: number | null): Rep {
    const { times, inner, over, blind } = this;
    this.clear();
    return { times, inner, over, blind, slip, gaps: times.slice(1).map((t, k) => t - times[k]) };
  }

  /** One turn as the cube reports it. A repetition that ends with it, done or gone wrong; null: it goes on, or was none. */
  push(move: string, at: number): Rep | null {
    if (move.includes("2")) return this.push(move[0], at) ?? this.push(move[0], at);
    if (at - this.lastAt > GIVEN_UP_MS) {
      this.clear();
      this.recent = [];
    }
    this.recent = [...this.recent, { move, at }].slice(-RECENT);
    const before = this.misses;
    const rep = this.read(move, at);
    if (this.misses === before) return this.settled(rep);
    // wrong as held now: is the cube held another way?
    const least = this.proved ? TURNS_TO_DOUBT : Math.min(2, this.recent.length);
    for (let from = 0; this.recent.length - from >= least; from++) {
      const again = this.recent.slice(from);
      const next = followHold({ notation: this.tokens.join(" "), moves: again.map((m) => m.move), current: this.frame, proved: this.proved });
      if (next.id === this.frame.id) continue;
      this.clear();
      this.frame = next;
      this.proved = false;
      let last: Rep | null = null;
      for (const m of again) last = this.read(m.move, m.at);
      return this.settled(last);
    }
    return rep;
  }
  private settled(rep: Rep | null): Rep | null {
    if (rep && rep.slip === null) {
      this.proved = true;
      this.recent = [];
    }
    return rep;
  }

  private read(move: string, at: number): Rep | null {
    const held = heldMove(move, this.frame);
    const face = held[0];
    const by = held.includes("'") ? -1 : 1;
    if ((this.i > 0 || this.half) && at - this.lastAt < PACKET_MS) this.blind = true;
    this.lastAt = at;

    if (this.extra) {
      const { by: b, at: when } = this.extra;
      this.extra = null;
      if (face === this.turns[this.i - 1].face && by === -b) {
        this.over ??= this.i - 1;
        this.times[this.i - 1] = at;
        return null;
      }
      if (this.i > 1) return this.wrong(face, by, at);
      // the first turn twice: the second one is where it begins
      this.times[0] = when;
    }
    // two opposite sides may go in either order
    const [due, after] = [this.turns[this.i], this.turns[this.i + 1]];
    if (after && !this.half && after.face === face && OPPOSITE[due.face] === face) [this.turns[this.i], this.turns[this.i + 1]] = [after, due];
    const t = this.turns[this.i];
    if (t.face === face && t.by === 2) {
      if (this.half?.by === by) return this.did(at, at - this.half.at);
      // begun the other way, and back
      this.half = this.half ? null : { by, at };
      return null;
    }
    if (this.half) return this.wrong(face, by, at);
    if (t.face === face && t.by === by) return this.did(at, null);
    const last = this.turns[this.i - 1];
    if (last?.face === face && (last.by === 2 || last.by === by)) {
      this.extra = { by, at };
      return null;
    }
    return this.wrong(face, by, at);
  }

  private did(at: number, inner: number | null): Rep | null {
    this.times.push(at);
    this.inner.push(inner);
    this.half = null;
    return ++this.i < this.turns.length ? null : this.end(null);
  }
  private wrong(face: string, by: number, at: number): Rep | null {
    this.misses++;
    const rep = this.i >= 2 ? this.end(this.i) : null;
    this.clear();
    // it may be the first turn of the next one
    const first = this.turns[0];
    if (face === first.face && first.by === 2) this.half = { by, at };
    else if (face === first.face && first.by === by) this.did(at, null);
    return rep;
  }
}
