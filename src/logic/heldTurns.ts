/**
 * What the hands did, from the cube's face turns and the track of its
 * gyroscope: which turns took two layers (r l f b u d) or were slices (M E S),
 * and where the whole cube was turned.
 *
 * A cube reports a turn against its core. A two-layer turn arrives as the turn
 * of the opposite side while the core goes with the hands: f is B and a z, r is
 * L and an x. In a fast algorithm the cube is in the new hold for a few
 * readings only, so waiting for it to settle (cubecore's GripRecorder) misses
 * most of them. Here the whole solve is weighed at once: of all the ways to
 * have held the cube, the one that fits the readings best with the least
 * turning of the cube (Viterbi over the 24 holds). At each turn the core either
 * stayed or went along by exactly that quarter, which is cheap; the whole cube
 * turned by itself costs more, and an x or z of its own in the middle of a
 * CFOP solve much more, as nobody does that.
 *
 * u and d look like a U turn with a y after it, and at the end they are the
 * same. They are called u or d only when both happened together (`TOGETHER_MS`).
 *
 * `known`: how the cube was held at some turns as an algorithm says (see
 * `heldByAlgorithm`): a last layer done with "f R U R' U' f'" can only have been
 * held one way. It also tells which side was the front all along.
 *
 * Pure.
 */

import { ALL_GRIPS, type Grip, IDENTITY_GRIP, type Quat, conjugate, gripQuaternion, mergeSlicesAndWides, multiply, rotateGrip, normalize, rotationBetween } from "@wodzik/cubecore/bluetooth";
import type { HeldToken } from "@wodzik/cubecore/bluetooth";
import { type Face, FACE_NORMAL } from "@wodzik/cubecore/core";
import type { RotationRecord } from "../types/solve";
import { heldMove } from "./algDrill/hold";
import { tokensOf } from "./algDrill/turns";
import type { TrackSample } from "./orientationTrack";

export interface TimedTurn {
  /** Physical, as the cube reports it. */
  move: string;
  relativeMs: number;
}
/** The whole cube turned by itself. */
export interface Regrip {
  after: number;
  fromMs: number;
  toMs: number;
  move: string;
}
export interface HeldTurns {
  /** The hold each turn was begun in; one more at the end. */
  grips: Grip[];
  /** The core went with the turn: a two-layer turn, or half of a slice. */
  core: boolean[];
  /** The first turns of the slices: the next one is their other half. */
  slices: ReadonlySet<number>;
  regrips: Regrip[];
  /** The mean cost of a reading: 0 fits exactly, `CAP` not at all. */
  off: number;
  /** All of it: of two ways to read the same turns the one that costs less is likelier. */
  cost: number;
}

const FACES: readonly Face[] = ["U", "R", "F", "D", "L", "B"];
const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };
const N = ALL_GRIPS.length;
const Q = ALL_GRIPS.map((g) => gripQuaternion(g));
const S45 = Math.SQRT1_2;
/** The hold after the core went with a quarter turn of `face` (clockwise as seen from it): the core turns the other way round it. */
const WITH: Record<string, number[]> = {};
for (const face of FACES)
  for (const back of [false, true]) {
    const n = FACE_NORMAL[face];
    const s = back ? -S45 : S45;
    const r: Quat = { x: n[0] * s, y: n[1] * s, z: n[2] * s, w: S45 };
    WITH[face + (back ? "'" : "")] = Q.map((q) => nearest(normalize(multiply(q, r))));
  }
function nearest(q: Quat): number {
  let best = 0;
  let most = -1;
  Q.forEach((g, i) => {
    const d = Math.abs(g.x * q.x + g.y * q.y + g.z * q.z + g.w * q.w);
    if (d > most) [most, best] = [d, i];
  });
  return best;
}
/** The hold after `move` with the core going along. */
function along(hold: number, move: string): number {
  const to = WITH[move[0] + (move.endsWith("'") ? "'" : "")];
  return move.includes("2") ? to[to[hold]] : to[hold];
}
/** A turn of the side on top or below. */
const level = (move: string, hold: number) => {
  const side = FACES.indexOf(move[0] as Face);
  return TOP[hold] === side || TOP[hold] === FACES.indexOf(OPPOSITE[move[0] as Face]);
};
const TOP = ALL_GRIPS.map((g) => FACES.indexOf(g.face.U as Face));

/** A reading arrives this much after what it shows. */
const LAG_MS = 80;
/** How far a hand's hold is from the square one, usually (degrees), and what a reading that fits no hold costs. */
const SPREAD = 15;
const CAP = 4.5;
/** A reading this far off and further costs `CAP`. */
const FAR = Math.cos((SPREAD * Math.sqrt(2 * CAP) * Math.PI) / 360);
const USUAL_GAP = 90;
/** What each kind of turning costs, in the same measure. */
const COST = {
  /** r l f b, or a slice. */
  wide: 2,
  /** u d: the same readings as a U and a y. */
  wideTop: 7,
  y: 8,
  /** x, z or both, before the first pair is begun and after it. */
  tip: 10,
  tipInside: 20,
  /** Any of them where an algorithm begins with it, or has it inside. */
  told: 1,
  /** Held at the start other than with the cross down. */
  start: 3,
  /** Another hold than the algorithm's, at each of its turns. */
  known: 8,
};
/** u and d: the core was half way round between these, seen from the turn's report, which comes when the side has arrived; a regrip after it is begun only then. */
const TOGETHER_MS = [-110, 55] as const;
/** The whole cube's turn is not looked for further than this from its middle. */
const TURN_MOST_MS = 600;
const USUAL_TURN_MS = 300;
/** The two reports of a slice, and of one that an algorithm has there. */
const SLICE_MS = 180;
const SLICE_TOLD_MS = 500;
/** How the cube is tilted changes this slowly. */
const LEAN_WINDOW = 2500;
const LEAN_MOST = 28;

/** What an algorithm says of a turn: the hold (`Grip.id`), and whether the whole cube is turned before it. */
export interface Told {
  grip: number;
  turned: boolean;
  /** The hold right after it. (Of a slice after both its turns: nobody knows with which of them the core went.) */
  after?: number;
  /** A slice: the cube reports two turns for it. */
  slice?: true;
}
export interface Reading {
  track: readonly TrackSample[];
  moves: readonly TimedTurn[];
  /** The side that is down. */
  cross: Face | null;
  /** From this turn on nobody turns the whole cube over (the cross is done). Default: from the start. */
  inside?: number;
  /** The hold at a turn, where an algorithm tells it. */
  known?: ReadonlyMap<number, Told>;
}

/** Null: too little to read. */
export function heldTurns(reading: Reading): HeldTurns | null {
  if (reading.track.length < 5 || !reading.moves.length) return null;
  const first = decode(reading, reading.track);
  // how the cube was tilted, and where the solver faced, moment by moment: taken out, and read again
  return finish(reading, decode(reading, levelled(reading.track, first)));
}

interface Path {
  track: readonly TrackSample[];
  /** The hold at each reading. */
  at: number[];
  /** Before each turn, and at the end; and right after each. */
  before: number[];
  after: number[];
  core: boolean[];
  cost: number;
  off: number;
}

function decode({ moves, cross, inside = 0, known }: Reading, track: readonly TrackSample[]): Path {
  let v = new Float64Array(N);
  for (let s = 0; s < N; s++) v[s] = cross && ALL_GRIPS[s].face.D !== cross ? COST.start : 0;
  // events in order: a turn at its own time, a reading when it was true
  const back: Int16Array[] = [];
  const kinds: number[] = [];
  let i = 0;
  let k = 0;
  let readings = 0;
  while (i < moves.length || k < track.length) {
    const turnFirst = i < moves.length && (k >= track.length || moves[i].relativeMs <= track[k].t - LAG_MS);
    const from = new Int16Array(N);
    const next = new Float64Array(N);
    if (turnFirst) {
      const { move } = moves[i];
      next.fill(Infinity);
      const told = known?.get(i)?.grip;
      const now = known?.get(i);
      const begun = known?.get(i - 1);
      // the second half of a slice, one turn of any other
      const after = now?.slice ? undefined : (begun?.slice ? begun.after : now?.after);
      const free = (s: number, to: number) => (now?.slice ? now.grip === s && now.after === to : begun?.slice ? begun.grip === s && begun.after === to : told === s && after === to);
      for (let s = 0; s < N; s++) {
        const here = v[s] + (told !== undefined && told !== s ? COST.known : 0);
        const stay = here + (after !== undefined && after !== s && (begun?.slice || told === s) ? COST.known : 0);
        if (stay < next[s]) [next[s], from[s]] = [stay, s];
        const to = along(s, move);
        // written so in the algorithm: nothing has to speak for it
        const c = here + (free(s, to) ? 0 : level(move, s) ? COST.wideTop : COST.wide);
        if (c < next[to]) [next[to], from[to]] = [c, s];
      }
      kinds.push(i++);
    } else {
      const { t, q } = track[k];
      const tip = known?.get(i)?.turned ? COST.told : i > inside ? COST.tipInside : COST.tip;
      const best = new Array<number>(6).fill(-1);
      let any = 0;
      for (let s = 0; s < N; s++) {
        if (best[TOP[s]] < 0 || v[s] < v[best[TOP[s]]]) best[TOP[s]] = s;
        if (v[s] < v[any]) any = s;
      }
      const weight = k ? Math.min(1.5, (t - track[k - 1].t) / USUAL_GAP) : 1;
      for (let s = 0; s < N; s++) {
        const same = best[TOP[s]];
        let [c, f] = [v[s], s];
        if (v[same] + COST.y < c) [c, f] = [v[same] + COST.y, same];
        if (v[any] + tip < c) [c, f] = [v[any] + tip, any];
        const g = Q[s];
        const near = Math.abs(g.x * q.x + g.y * q.y + g.z * q.z + g.w * q.w);
        next[s] = c + weight * (near <= FAR ? CAP : ((Math.acos(Math.min(1, near)) * 360) / Math.PI / SPREAD) ** 2 / 2);
        from[s] = f;
      }
      readings += weight;
      kinds.push(-1 - k++);
    }
    back.push(from);
    v = next;
  }
  let s = 0;
  for (let j = 1; j < N; j++) if (v[j] < v[s]) s = j;
  const path: Path = { track, at: [], before: [], after: [], core: [], cost: v[s], off: v[s] / Math.max(1, readings) };
  path.before[moves.length] = s;
  for (let e = back.length - 1; e >= 0; e--) {
    const p = back[e][s];
    if (kinds[e] >= 0) {
      path.before[kinds[e]] = p;
      path.after[kinds[e]] = s;
      path.core[kinds[e]] = p !== s;
    } else path.at[-1 - kinds[e]] = s;
    s = p;
  }
  return path;
}

function levelled(track: readonly TrackSample[], path: Path): TrackSample[] {
  const off = track.map(({ q }, k) => {
    const r = normalize(multiply(q, conjugate(Q[path.at[k]])));
    return r.w < 0 ? { x: -r.x, y: -r.y, z: -r.z, w: -r.w } : r;
  });
  // within half of a quarter turn, or it says nothing about the tilt
  const fits = off.map((r) => r.w > Math.cos((22.5 * Math.PI) / 180));
  let from = 0;
  let to = 0;
  return track.map(({ t, q }) => {
    while (track[from].t < t - LEAN_WINDOW) from++;
    while (to < track.length && track[to].t <= t + LEAN_WINDOW) to++;
    let [x, y, z, w, n] = [0, 0, 0, 0, 0];
    for (let j = from; j < to; j++)
      if (fits[j]) {
        x += off[j].x;
        y += off[j].y;
        z += off[j].z;
        w += off[j].w;
        n++;
      }
    if (n < 5) return { t, q };
    const mean = normalize({ x, y, z, w });
    if ((Math.acos(Math.min(1, mean.w)) * 360) / Math.PI > LEAN_MOST) return { t, q };
    return { t, q: normalize(multiply(conjugate(mean), q)) };
  });
}

function finish({ moves, known }: Reading, path: Path): HeldTurns {
  const { track } = path;
  const slices = new Set<number>();
  const core = slicesFirst(moves, path.core, slices, known);
  const regrips: Regrip[] = [];
  /** The way from one hold to the other, in time: when it was begun, half and done. */
  const way = (a: number, b: number, about: number): [number, number, number] => {
    const [from, to] = [Q[a], Q[b]];
    const share = (q: Quat) => {
      const d = (g: Quat) => Math.acos(Math.min(1, Math.abs(g.x * q.x + g.y * q.y + g.z * q.z + g.w * q.w)));
      const [x, y] = [d(from), d(to)];
      return x / (x + y || 1);
    };
    const when = (k: number) => track[k].t - LAG_MS;
    // half way there: the crossing nearest to the moment asked about
    let near = -1;
    let mid = about;
    for (let k = 1; k < track.length; k++) {
      const [x, y] = [share(track[k - 1].q), share(track[k].q)];
      if (x >= 0.5 || y < 0.5) continue;
      const t = when(k - 1) + ((0.5 - x) / (y - x)) * (when(k) - when(k - 1));
      if (near < 0 || Math.abs(t - about) < Math.abs(mid - about)) [near, mid] = [k, t];
    }
    if (near < 0) return [about, about, about];
    // the middle half is seen well, the ends are lost in the wobble of a hand
    let quarter = NaN;
    for (let k = near - 1, o = 0.5; k >= 0 && mid - when(k) < TURN_MOST_MS; k--) {
      const s = share(track[k].q);
      if (s <= 0.25) {
        const [t, next] = [when(k), k + 1 < near ? when(k + 1) : mid];
        quarter = t + ((0.25 - s) / (o - s)) * (next - t);
        break;
      }
      o = s;
    }
    let rest = NaN;
    for (let k = near, o = 0.5; k < track.length && when(k) - mid < TURN_MOST_MS; k++) {
      const s = share(track[k].q);
      if (s >= 0.75) {
        const [t, last] = [when(k), k > near ? when(k - 1) : mid];
        rest = t - ((s - 0.75) / (s - o)) * (t - last);
        break;
      }
      o = s;
    }
    // never seen settled on one side of it, or on both: as long as on the other, or as such a turn usually takes
    if (Number.isNaN(quarter)) quarter = Number.isNaN(rest) ? mid - USUAL_TURN_MS / 4 : 2 * mid - rest;
    if (Number.isNaN(rest)) rest = 2 * mid - quarter;
    const begun = quarter - (rest - quarter) / 2;
    const done = rest + (rest - quarter) / 2;
    return [begun, mid, done];
  };

  const together = (t: number, [, mid]: [number, number, number]) => mid - t >= TOGETHER_MS[0] && mid - t <= TOGETHER_MS[1];

  // u and d, or a turn of the top and a y
  const grips = [...path.before];
  // where the core went with another turn than found first, the holds between the two are others
  core.forEach((went, i) => {
    if (went === path.core[i] || i + 1 >= grips.length) return;
    const s = grips[i];
    grips[i + 1] = went ? along(s, moves[i].move) : path.core[i] ? s : grips[i + 1];
  });
  core.forEach((went, i) => {
    if (!went) return;
    const [a, b] = [grips[i], grips[i + 1]];
    if (TOP[a] !== TOP[b]) return;
    // written as one in the algorithm it is part of
    const next = known?.get(i + 1);
    if (known?.has(i) && next && !next.turned && next.grip === b) return;
    const [begun, mid, done] = way(a, b, moves[i].relativeMs);
    const t = moves[i].relativeMs;
    if (slices.has(i) || slices.has(i - 1) || together(t, [begun, mid, done])) return;
    core[i] = false;
    const move = rotationBetween(ALL_GRIPS[a], ALL_GRIPS[b]);
    if (mid < t) grips[i] = b;
    regrips.push({ after: mid < t ? i : i + 1, fromMs: Math.max(0, Math.round(begun)), toMs: Math.max(0, Math.round(done)), move });
  });
  // the others: where the hold changed between two turns
  let k = 0;
  for (let i = 0; i <= moves.length; i++) {
    const until = i < moves.length ? moves[i].relativeMs : Infinity;
    let when = 0;
    const start = i ? path.after[i - 1] : path.before[0];
    let hold = start;
    for (; k < track.length && track[k].t - LAG_MS < until; k++)
      if (path.at[k] !== hold) {
        hold = path.at[k];
        when = track[k].t - LAG_MS;
      }
    if (hold === start || i === 0 || i === moves.length) continue;
    const [begun, , done] = way(start, hold, when);
    // a y at the very moment of a turn of the top before or after it is the u or d that turn was
    const one = [i, i - 1].find((n) => {
      if (core[n] || known?.has(n) || TOP[start] !== TOP[hold] || !level(moves[n].move, start)) return false;
      return along(start, moves[n].move) === hold && together(moves[n].relativeMs, way(start, hold, moves[n].relativeMs));
    });
    if (one !== undefined) {
      core[one] = true;
      grips[i] = one === i ? start : hold;
      continue;
    }
    regrips.push({ after: i, fromMs: Math.max(0, Math.round(Math.min(begun, when))), toMs: Math.max(0, Math.round(Math.max(done, when))), move: rotationBetween(ALL_GRIPS[start], ALL_GRIPS[hold]) });
  }
  regrips.sort((a, b) => a.after - b.after || a.fromMs - b.fromMs);
  return { grips: grips.map((g) => ALL_GRIPS[g]), core, slices, regrips, off: path.off, cost: path.cost };
}

/**
 * L R' R' and one quarter of the core: which of the three it went with cannot
 * be seen. Two sides turned at once are a slice, so it went with those.
 */
function slicesFirst(moves: readonly TimedTurn[], went: readonly boolean[], slices: Set<number>, known?: Reading["known"]): boolean[] {
  const core = [...went];
  const side = (i: number) => moves[i]?.move[0] as Face;
  const back = (i: number) => moves[i].move.endsWith("'");
  /** An algorithm says what this turn is. */
  const told = (i: number) => known?.has(i) || known?.get(i - 1)?.slice;
  const pair = (i: number) => {
    if (i < 0 || !moves[i + 1] || side(i + 1) !== OPPOSITE[side(i)] || back(i) === back(i + 1)) return false;
    const ms = moves[i + 1].relativeMs - moves[i].relativeMs;
    return known?.get(i)?.slice ? ms <= SLICE_TOLD_MS : ms <= SLICE_MS && !told(i) && !told(i + 1);
  };
  const free = (i: number) => !slices.has(i - 1) && !slices.has(i) && !slices.has(i + 1);
  for (let i = 0; i < moves.length; i++) if (pair(i) && core[i] !== core[i + 1] && free(i)) slices.add(i);
  core.forEach((_, i) => {
    if (!core[i] || slices.has(i) || slices.has(i - 1)) return;
    for (const dir of [-1, 1])
      for (let j = i + dir; moves[j] && (side(j) === side(i) || side(j) === OPPOSITE[side(i)]) && Math.abs(moves[j].relativeMs - moves[i].relativeMs) <= SLICE_TOLD_MS; j += dir) {
        const a = pair(j) ? j : pair(j - 1) ? j - 1 : -1;
        if (a < 0 || core[a] || core[a + 1] || !free(a)) continue;
        // it has to go the same way with it
        if ((side(a) === side(i)) !== (back(a) === back(i))) continue;
        core[i] = false;
        core[a] = true;
        slices.add(a);
        return;
      }
  });
  return core;
}

// ─── written down, and read again ───

/** As a record keeps it: `of`: the core went with that many turns before it; `ms`: how long the whole cube took to turn. */
export function recordOf({ grips, core, slices, regrips }: HeldTurns, moves: readonly TimedTurn[]): { startRotation: string; rotations: RotationRecord[] } {
  const rotations: RotationRecord[] = regrips.map((r) => ({ after: r.after, t: r.toMs, move: r.move, ms: r.toMs - r.fromMs }));
  core.forEach((went, i) => {
    if (went) rotations.push({ after: i + (slices.has(i) ? 2 : 1), t: moves[i].relativeMs, move: "", of: slices.has(i) || slices.has(i - 1) ? 2 : 1 });
  });
  // in the letters of the hold they were made in
  let hold = grips[0];
  const inOrder = rotations.sort((a, b) => a.after - b.after || (b.of ?? 0) - (a.of ?? 0) || a.t - b.t);
  for (const r of inOrder) {
    if (r.of) {
      // both halves of a slice take the core the same way
      const next = ALL_GRIPS[along(hold.id, moves[r.after - 1].move)];
      r.move = rotationBetween(hold, next);
    }
    hold = rotateGrip(hold, r.move);
  }
  return { startRotation: rotationBetween(IDENTITY_GRIP, grips[0]), rotations: inOrder };
}

/** The rotations were read by `heldTurns`: which of them belong to a turn is known, not guessed. */
export const isRead = (rotations: readonly RotationRecord[] | undefined): boolean => !!rotations?.some((r) => r.of || r.ms !== undefined);
/** The whole cube turned: not what a two-layer turn did to it. */
export const regripsIn = <R extends RotationRecord>(rotations: readonly R[] | undefined): R[] => (rotations ?? []).filter((r) => !r.of);

/** The turns as the hands made them; a kind of two-layer turn or slice not `allowed` stays a turn of a side and a rotation. */
export function tokensOfRead(moves: readonly { move: string; t: number }[], startRotation: string, rotations: readonly RotationRecord[], allowed: ReadonlySet<string>): HeldToken[] {
  const out: HeldToken[] = [];
  let hold = rotateGrip(IDENTITY_GRIP, startRotation);
  /** By the first of its turns, what took the core along. */
  const own = new Map<number, RotationRecord>();
  for (const r of rotations) if (r.of) own.set(r.after - r.of, r);
  for (let i = 0; i < moves.length; i++) {
    const here = rotations.filter((r) => !r.of && r.after === i);
    if (here.length) {
      const to = here.reduce((g, r) => rotateGrip(g, r.move), hold);
      const move = rotationBetween(hold, to);
      if (move) out.push({ kind: "rotation", move, t: here[0].t, after: i });
      hold = to;
    }
    const r = own.get(i);
    const turns = Array.from({ length: r?.of ?? 1 }, (_, n) => i + n).filter((n) => moves[n]);
    // (the times are for cubecore: what belongs together is known here)
    const group: HeldToken[] = turns.map((n) => ({ kind: "move", move: heldMove(moves[n].move, hold), t: moves[i].t, index: n }));
    if (r) {
      out.push(...mergeSlicesAndWides([...group, { kind: "rotation", move: r.move, t: moves[i].t, after: i + turns.length }], new Set(allowed)));
      hold = rotateGrip(hold, r.move);
      i += turns.length - 1;
    } else out.push(...group);
  }
  return out;
}

// ─── what an algorithm says ───

const ALONG: Record<string, [Face, string]> = { r: ["L", "x"], l: ["R", "x'"], u: ["D", "y"], d: ["U", "y'"], f: ["B", "z"], b: ["F", "z'"] };
/** M goes as L, E as D, S as F: what the cube reports, and where its core goes. */
const SLICE: Record<string, [string, string, string]> = { M: ["R", "L'", "x'"], E: ["U", "D'", "y'"], S: ["F'", "B", "z"] };
const inverse = (m: string) => (m.endsWith("'") ? m[0] : `${m}'`);

interface Step {
  /** The turns the cube reports for it (physical), in any order; "R*": either way round. */
  turns: string[];
  grip: Grip;
  /** The whole cube is turned before it. */
  turned: boolean;
  after?: number;
  slice?: true;
}
/** An algorithm as a cube reports it, begun in `grip`, and the hold it ends in. Null: something in it is no turn. */
function stepsOf(alg: string, begin: Grip): { steps: Step[]; end: Told } | null {
  const steps: Step[] = [];
  let grip = begin;
  let turned = false;
  for (const token of tokensOf(alg)) {
    const wide = /^[RLUDFB]w/.test(token);
    const face = wide ? token[0].toLowerCase() : token[0];
    const rest = token.slice(wide ? 2 : 1);
    const half = rest.includes("2");
    const back = !half && rest === "'";
    if (!/^(2'?|')?$/.test(rest)) return null;
    if ("xyz".includes(face)) {
      grip = rotateGrip(grip, face + (half ? "2" : back ? "'" : ""));
      turned = true;
      continue;
    }
    const slice = SLICE[face];
    const along = ALONG[face];
    if (!slice && !along && !FACES.includes(face as Face)) return null;
    const says = (m: string) => {
      const [f, prime] = [m[0] as Face, m.endsWith("'")];
      return grip.face[f] + (half ? "*" : prime !== back ? "'" : "");
    };
    const once = slice ? [says(slice[0]), says(slice[1])] : [says(along ? along[0] : face)];
    const core = slice?.[2] ?? along?.[1];
    const is = slice && { slice: true as const };
    if (half) {
      // (a slice's two halves: which way round, both the same)
      steps.push({ turns: once, grip, turned, ...is });
      if (core) grip = rotateGrip(grip, core);
      steps.at(-1)!.after = grip.id;
      steps.push({ turns: once, grip, turned: false, ...is });
      if (core) grip = rotateGrip(grip, core);
      steps.at(-1)!.after = grip.id;
      turned = false;
      continue;
    }
    steps.push({ turns: once, grip, turned, ...is });
    turned = false;
    if (core) grip = rotateGrip(grip, back ? inverse(core) : core);
    steps.at(-1)!.after = grip.id;
  }
  return { steps, end: { grip: grip.id, turned } };
}

/**
 * How the cube was held while the turns from `from` on were made, if they are
 * one of these algorithms, with `down` down: the hold at each of its turns. The
 * top may have been turned before it. More than one where the cube reports the
 * same for two of them: "r' F' r U" and "L' U' L U" are the same turns. The
 * readings have to say then. `place`: of the algorithm in the list, the usual
 * ones come first there. Empty: none of them.
 */
export function heldByAlgorithm(algs: readonly string[], moves: readonly string[], from: number, down: Face): { known: Map<number, Told>; place: number }[] {
  const found = new Map<string, { known: Map<number, Told>; place: number }>();
  const top = OPPOSITE[down];
  for (const [place, alg] of algs.entries())
    for (const begin of ALL_GRIPS) {
      if (begin.face.D !== down) continue;
      const { steps, end } = stepsOf(alg, begin) ?? { steps: [], end: null };
      if (!steps.length) continue;
      const count = steps.reduce((n, s) => n + s.turns.length, 0);
      for (let at = from; at + count <= moves.length; at++) {
        const known = new Map<number, Told>();
        let i = at;
        const fits = steps.every((s) => {
          const made = moves.slice(i, i + s.turns.length);
          known.set(i, { grip: s.grip.id, turned: s.turned, ...(s.after !== undefined && { after: s.after }), ...(s.slice && { slice: true }) });
          i += s.turns.length;
          const want = [...s.turns];
          return made.every((m) => {
            const n = want.findIndex((w) => w === m || (w[1] === "*" && w[0] === m[0]));
            if (n < 0) return false;
            want.splice(n, 1);
            return true;
          });
        });
        if (fits) {
          if (end?.turned && i < moves.length && ALL_GRIPS[end.grip].face.D === down) known.set(i, end);
          const key = [...known].map(([i, t]) => `${i}:${t.grip}`).join();
          if (!found.has(key)) found.set(key, { known, place });
          break;
        }
        if (moves[at][0] !== top) break;
      }
    }
  return [...found.values()];
}
