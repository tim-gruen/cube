/**
 * The solver's distance tables, built quickly. The same tables as cubecore's
 * (byte for byte, the test beside this file), by the name it keeps them under:
 * how many turns up to five pieces are from their goal, wherever they are.
 *
 * What costs time is 80 million turns of five pieces each. Here two pieces are
 * one number, so a turn is three look-ups in small tables instead of five and
 * as many comparisons.
 *
 * And most tables are another one seen from another side: the cross with the
 * front left edge is the cross with the front right one, the cube turned round
 * (or in a mirror). Such a table is read off the other (`turnedTable`) in a
 * tenth of the time, and only one of them has to be kept (`mainKey`): two for
 * all crosses and pairs, one for the Roux blocks.
 *
 * Pure.
 */

import { type Move, applyMoves, solvedState, toCubies } from "@wodzik/cubecore/core";
import { MOVES } from "./crossCoach/crossModel";

/** Where a piece goes, as place × 2 (3) + twist: [value × 18 + turn]. */
const NEXT = { e: new Uint8Array(24 * 18), c: new Uint8Array(24 * 18) };
MOVES.forEach((move: Move, m) => {
  const s = toCubies(applyMoves(solvedState(), [move]))!;
  s.ep.forEach((from, to) => {
    for (let o = 0; o < 2; o++) NEXT.e[(from * 2 + o) * 18 + m] = to * 2 + ((o + s.eo[to]) % 2);
  });
  s.cp.forEach((from, to) => {
    for (let o = 0; o < 3; o++) NEXT.c[(from * 3 + o) * 18 + m] = to * 3 + ((o + s.co[to]) % 3);
  });
});

interface Group {
  pieces: { kind: "e" | "c"; id: number }[];
  goals: number[][] | null;
  moves: number[];
}
/** "v1:e4,e5,c4|g:8.10.12;…|m:0.1.2": the name cubecore keeps a table under. Null: another version, or not known. */
function read(key: string): Group | null {
  const m = key.match(/^v1:((?:[ec]\d+,?)+)(?:\|g:([\d.;]+))?(?:\|m:([\d.]+))?$/);
  if (!m) return null;
  return {
    pieces: m[1].split(",").map((p) => ({ kind: p[0] as "e" | "c", id: Number(p.slice(1)) })),
    goals: m[2] ? m[2].split(";").map((g) => g.split(".").map(Number)) : null,
    moves: m[3] ? m[3].split(".").map(Number) : MOVES.map((_, i) => i),
  };
}

/** Two pieces (one, none) as one number under each of the turns, already times `scale`. */
function pairNext(pieces: Group["pieces"], moves: readonly number[], scale: number): Int32Array {
  const n = moves.length;
  const size = 24 ** pieces.length;
  const out = new Int32Array(size * n);
  for (let v = 0; v < size; v++)
    moves.forEach((m, k) => {
      const [a, b] = [v % 24, Math.floor(v / 24)];
      const [x, y] = [pieces[0] ? NEXT[pieces[0].kind][a * 18 + m] : 0, pieces[1] ? NEXT[pieces[1].kind][b * 18 + m] : 0];
      out[v * n + k] = (x + 24 * y) * scale;
    });
  return out;
}

/** Writes the places without a distance to `out`, leaving out those with two pieces in one spot. Returns how many. */
function openPlaces(pieces: Group["pieces"], dist: Int8Array, out: Int32Array): number {
  // Which spots two pieces take, a bit each; -1: the same one twice.
  const taken = (two: Group["pieces"]) =>
    Int32Array.from({ length: 24 ** two.length }, (_, v) => {
      const [a, b] = two.map((p, i) => 1 << (Math.floor((i ? Math.floor(v / 24) : v % 24) / (p.kind === "e" ? 2 : 3)) + (p.kind === "e" ? 0 : 12)));
      return a !== undefined && a === b ? -1 : (a ?? 0) | (b ?? 0);
    });
  const [low, mid, high] = [taken(pieces.slice(0, 2)), taken(pieces.slice(2, 4)), taken(pieces.slice(4, 5))];
  let count = 0;
  for (let c = 0; c < high.length; c++)
    for (let b = 0; b < mid.length; b++) {
      if (mid[b] < 0 || mid[b] & high[c]) continue;
      const rest = mid[b] | high[c];
      const at = (c * 576 + b) * 576;
      for (let a = 0; a < low.length; a++) if (dist[at + a] < 0 && low[a] >= 0 && !(low[a] & rest)) out[count++] = at + a;
    }
  return count;
}

/** Null: a name this does not know, so cubecore builds it itself. */
export function buildTable(key: string): Int8Array | null {
  const g = read(key);
  if (!g || g.pieces.length > 5) return null;
  const n = g.moves.length;
  const dist = new Int8Array(24 ** g.pieces.length).fill(-1);
  const queue = new Int32Array(dist.length);
  const [first, second, third] = [pairNext(g.pieces.slice(0, 2), g.moves, 1), pairNext(g.pieces.slice(2, 4), g.moves, 576), pairNext(g.pieces.slice(4, 5), g.moves, 576 * 576)];
  let tail = 0;
  for (const goal of g.goals ?? [g.pieces.map((p) => p.id * (p.kind === "e" ? 2 : 3))]) {
    const at = goal.reduce((sum, v, i) => sum + v * 24 ** i, 0);
    if (dist[at] === 0) continue;
    dist[at] = 0;
    queue[tail++] = at;
  }
  // Level by level. In the last ones nearly every turn leads somewhere known: from there on the places still
  // open are asked whether one next to them is known, which most answer with the first turns.
  const places = g.pieces.map((p, i) => (p.kind === "e" ? 12 : 8) - g.pieces.slice(0, i).filter((q) => q.kind === p.kind).length);
  const all = n === 18 ? g.pieces.reduce((x, p, i) => x * places[i] * (p.kind === "e" ? 2 : 3), 1) : Infinity;
  let head = 0;
  let d = 1;
  for (; head < tail && all - tail > 2 * (tail - head); d++)
    for (const end = tail; head < end; head++) {
      const s = queue[head];
      const rest = (s / 576) | 0;
      const high = (rest / 576) | 0;
      let a = (s - rest * 576) * n;
      let b = (rest - high * 576) * n;
      let c = high * n;
      for (let k = 0; k < n; k++) {
        const to = first[a++] + second[b++] + third[c++];
        if (dist[to] < 0) {
          dist[to] = d;
          queue[tail++] = to;
        }
      }
    }
  if (tail === all || head === tail) return dist;
  let open = openPlaces(g.pieces, dist, queue);
  for (let before = -1; open && open !== before; d++) {
    before = open;
    open = 0;
    for (let i = 0; i < before; i++) {
      const s = queue[i];
      const rest = (s / 576) | 0;
      const high = (rest / 576) | 0;
      let a = (s - rest * 576) * n;
      let b = (rest - high * 576) * n;
      let c = high * n;
      const end = a + n;
      while (a < end && dist[first[a++] + second[b++] + third[c++]] !== d - 1);
      // The loop ends early on a hit, or on the very last turn: that one is looked at again.
      if (a < end || dist[first[a - 1] + second[b - 1] + third[c - 1]] === d - 1) dist[s] = d;
      else queue[open++] = s;
    }
  }
  return dist;
}

// ─── the same table from another side ───

const FACES = "URFDLB";
/** Every way to look at a cube, mirrors too, as where the faces go. */
const VIEWS: string[] = (() => {
  const out: string[] = [];
  const axis = (f: string) => FACES.indexOf(f) % 3;
  for (const u of FACES) for (const r of FACES) for (const f of FACES)
    if (new Set([axis(u), axis(r), axis(f)]).size === 3) out.push([u, r, f, ...[u, r, f].map((x) => FACES[(FACES.indexOf(x) + 3) % 6])].join(""));
  return out;
})();
const RIGHT_WAY = (view: string): boolean => {
  // A turn keeps U R F clockwise around their corner, a mirror does not.
  const [u, r, f] = [...view.slice(0, 3)].map((x) => FACES.indexOf(x));
  const sign = [u, r, f].filter((x) => x >= 3).length % 2 ? -1 : 1;
  const order = [u % 3, r % 3, f % 3].join("");
  return (["012", "120", "201"].includes(order) ? 1 : -1) * sign > 0;
};
const turnSeen = (view: string, right: boolean, m: number): number => FACES.indexOf(view[Math.floor(m / 3)]) * 3 + (right ? m % 3 : 2 - (m % 3));

const NAMES = {
  e: ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"],
  c: ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"],
};
const sorted = (name: string) => [...name].sort().join("");
const pieceSeen = (view: string, kind: "e" | "c", id: number): number => {
  const name = sorted([...NAMES[kind][id]].map((f) => view[FACES.indexOf(f)]).join(""));
  return NAMES[kind].findIndex((n) => sorted(n) === name);
};
const homeOf = (kind: "e" | "c", id: number) => id * (kind === "e" ? 2 : 3);

/** Where the piece `to` is when `from` is at `v`, all seen from the other side: found by turning both along. */
function valuesSeen(view: string, right: boolean, kind: "e" | "c", from: number, to: number): Int32Array {
  const out = new Int32Array(24).fill(-1);
  const at = [homeOf(kind, from)];
  out[at[0]] = homeOf(kind, to);
  for (const v of at)
    for (let m = 0; m < 18; m++) {
      const next = NEXT[kind][v * 18 + m];
      if (out[next] >= 0) continue;
      out[next] = NEXT[kind][out[v] * 18 + turnSeen(view, right, m)];
      at.push(next);
    }
  return out;
}

const nameOf = (pieces: Group["pieces"]) => `v1:${pieces.map((p) => `${p.kind}${p.id}`).join(",")}`;
/** Only whole tables: every turn allowed, the pieces at home the goal. */
const plain = (key: string): Group | null => {
  const g = read(key);
  return g && !g.goals && g.moves.length === 18 && g.pieces.length === 5 ? g : null;
};
/** The pieces seen from every side, each list in one order. */
const seenFrom = (g: Group) =>
  VIEWS.map((view) => ({ view, pieces: g.pieces.map((p) => ({ kind: p.kind, id: pieceSeen(view, p.kind, p.id) })).sort((a, b) => (a.kind === b.kind ? a.id - b.id : a.kind === "e" ? -1 : 1)) }));

/** The one of all the tables that are the same from another side that is built and kept. Itself where there is none. */
export function mainKey(key: string): string {
  const g = plain(key);
  return g ? seenFrom(g).map((x) => nameOf(x.pieces)).sort()[0] : key;
}

/** The table `key`, read off the one of `mainKey(key)`. */
export function turnedTable(key: string, main: Int8Array): Int8Array {
  const g = plain(key);
  const name = mainKey(key);
  if (!g || key === name) return main;
  const { view, pieces } = seenFrom(g).find((x) => nameOf(x.pieces) === name)!;
  const right = RIGHT_WAY(view);
  const parts = g.pieces.map((p) => {
    const to = pieceSeen(view, p.kind, p.id);
    const scale = 24 ** pieces.findIndex((x) => x.kind === p.kind && x.id === to);
    return valuesSeen(view, right, p.kind, p.id, to).map((v) => v * scale);
  });
  const two = (a: Int32Array, b: Int32Array) => Int32Array.from({ length: 576 }, (_, v) => a[v % 24] + b[Math.floor(v / 24)]);
  const [low, high] = [two(parts[0], parts[1]), two(parts[2], parts[3])];
  const out = new Int8Array(main.length);
  let at = 0;
  for (let c = 0; c < 24; c++)
    for (let b = 0; b < 576; b++) {
      const rest = parts[4][c] + high[b];
      for (let a = 0; a < 576; a++) out[at++] = main[rest + low[a]];
    }
  return out;
}
