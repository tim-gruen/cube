/**
 * Algorithm mistakes in OLL / PLL (addendum 2.2): how far a played sequence
 * follows a case's algorithm, and what went wrong when a unit's moves did not
 * end in its own case's algorithm (or did, after a false start).
 *
 * Moves are compared as axis groups: consecutive turns on one axis form a
 * group (per-face net quarter turns), and a group that nets to nothing
 * disappears — so `R L` = `L R`, and an undone slip in the middle does not
 * count as a difference. The algorithm texts come from the user's own sets
 * (caseStats.drillCase); each variant is tried from the four y angles.
 *
 * No solver and no tracker: face turns, `view` checks and the case recognisers.
 *
 * Pure (a module cache of each case's variants).
 */

import { type Face, type Frame, OrientationTracker, type State, applyMoves, checks, invert, parseAlg, solvedState, view } from "@wodzik/cubecore/core";
import { recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { type CaseKind } from "../solveCases";
import { drillCase } from "../caseStats";
import { isRotation, tokensOf } from "../algDrill/turns";
import { algorithmsVersion } from "../../services/algOverlayStore";
import type { AlgIssue, AlgSlip } from "./types";

const AXIS: Record<string, number> = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 };
/** Relabel by one y (F → L → B → R → F). */
const Y: Record<string, string> = { F: "L", L: "B", B: "R", R: "F", U: "U", D: "D" };
const Y_INV: Record<string, string> = { L: "F", B: "L", R: "B", F: "R", U: "U", D: "D" };
const quarters = (m: string) => (m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1);
const SUFFIX = ["", "", "2", "'"];

export interface Group {
  axis: number;
  /** Net quarter turns per face, 1 … 3. */
  net: Record<string, number>;
  /** Input indices of its first and last move. */
  from: number;
  to: number;
}

/** Push one move onto a group stack (mutates it). */
function pushMove(st: Group[], m: string, i: number): void {
  const f = m[0];
  const top = st[st.length - 1];
  if (top && top.axis === AXIS[f]) {
    const n = ((top.net[f] ?? 0) + quarters(m)) % 4;
    const net = { ...top.net };
    if (n) net[f] = n;
    else delete net[f];
    if (!Object.keys(net).length) st.pop();
    else st[st.length - 1] = { ...top, net, to: i };
  } else st.push({ axis: AXIS[f], net: { [f]: quarters(m) }, from: i, to: i });
}

/** Stack reduction by axis: consecutive turns on one axis form a group; a group that nets to nothing is popped. */
export function reduceGroups(moves: readonly string[]): Group[] {
  const st: Group[] = [];
  moves.forEach((m, i) => pushMove(st, m, i));
  return st;
}

const sameGroup = (a: Group, b: Group) =>
  a.axis === b.axis && Object.keys(a.net).length === Object.keys(b.net).length && Object.keys(a.net).every((f) => a.net[f] === b.net[f]);
/** The group without its U: a last turn of the top beside a D is no part of the algorithm (an algorithm that ends in D' with the top turned at once). */
const withoutU = (g: Group): Group => {
  if (g.net.U === undefined || g.net.D === undefined) return g;
  const { U: _, ...net } = g.net;
  return { ...g, net };
};
/** The same; at an end of the algorithm (`end`) the top may have been turned beside it. */
const fits = (a: Group, b: Group, end: boolean) => sameGroup(a, b) || (end && sameGroup(withoutU(a), withoutU(b)));
/** `g` is on its way to `a`: same axis, every face of g is in a, at a's amount or a quarter of a's half turn. */
const partOf = (g: Group, a: Group) =>
  g.axis === a.axis && !sameGroup(g, a) && Object.keys(g.net).every((f) => a.net[f] !== undefined && (g.net[f] === a.net[f] || (a.net[f] === 2 && g.net[f] !== 2)));
const onlyU = (g: Group) => g.axis === 0 && Object.keys(g.net).every((f) => f === "U");
const leadingU = (gs: readonly Group[]) => {
  let k = 0;
  while (k < gs.length && onlyU(gs[k])) k++;
  return k;
};
export const formatGroup = (g: Group, relabel?: Record<string, string>) =>
  Object.entries(g.net)
    .map(([f, n]) => (relabel ? relabel[f] : f) + SUFFIX[n])
    .join(" ");

interface Variant {
  alg: string;
  /** Written in face turns only (its move numbers are its tokens). */
  pure: boolean;
  isDefault: boolean;
  /** Canonical face turns relabelled by y^k, k = 0 … 3. */
  turns: string[][];
  /** Groups per angle. */
  groups: Group[][];
  /** The written moves, the one each face turn belongs to, and how the cube is held before each. */
  tokens: string[];
  tokenOf: number[];
  frames: Frame[];
}

/** Undo y^k: the letters of a relabelled turn in the variant's own frame. */
function unrotate(k: number): Record<string, string> {
  const inv: Record<string, string> = {};
  for (const f of Object.keys(Y_INV)) {
    let x = f;
    for (let j = 0; j < k; j++) x = Y_INV[x];
    inv[f] = x;
  }
  return inv;
}

const variantCache = new Map<string, Variant[]>();
/** The algorithms the cache is of. */
let cachedVersion = 0;
const FACE_TURN_SUFFIX: Record<number, string> = { 1: "", 2: "2", [-1]: "'" };

/** The case's algorithms in the user's set, as face turns from each y angle (cached per case). */
export function variants(kind: string, name: string): Variant[] {
  if (cachedVersion !== algorithmsVersion()) clearAlgCache();
  const key = `${kind}|${name}`;
  const hit = variantCache.get(key);
  if (hit) return hit;
  const out: Variant[] = [];
  for (const a of drillCase(kind as CaseKind, name)?.algList ?? []) {
    const alg = a.alg.replace(/[()]/g, " ");
    try {
      const tokens = tokensOf(alg);
      const held = new OrientationTracker();
      const base: string[] = [];
      const tokenOf: number[] = [];
      const frames: Frame[] = [];
      for (const [i, token] of tokens.entries()) {
        frames.push(held.frame);
        for (const m of parseAlg(token).flatMap((x) => held.push(x))) {
          base.push(`${String(m.family)}${FACE_TURN_SUFFIX[m.amount] ?? ""}`);
          tokenOf.push(i);
        }
      }
      const turns = [base];
      for (let k = 1; k < 4; k++) turns.push(turns[k - 1].map((m) => Y[m[0]] + m.slice(1)));
      out.push({ alg: a.alg, pure: /^[URFDLB2' ]*$/.test(alg.trim()), isDefault: !!a.isDefault, turns, groups: turns.map((t) => reduceGroups(t)), tokens, tokenOf, frames });
    } catch {
      /* an algorithm cubecore cannot read: ignored */
    }
  }
  variantCache.set(key, out);
  return out;
}

/** Forget the cached variants (the user's algorithm sets changed). */
export function clearAlgCache(): void {
  variantCache.clear();
  cachedVersion = algorithmsVersion();
}

export interface Comparison {
  alg: string;
  y: number;
  /** It is the one chosen for the case (or the app's own, without a choice). */
  chosen: boolean;
  /** Groups of the algorithm (after its leading U) followed before it diverged. */
  matched: number;
  /** The whole algorithm was played (anything after it only U turns). */
  full: boolean;
  /** Index (into the compared moves) of the first move that left the algorithm; null: never left it. */
  at: number | null;
  /** 1-based written move of the algorithm where it left it: turns of the top before it and rotations not counted. */
  step: number | null;
  expected: string | null;
  played: string | null;
  /** The same as a place in the written algorithm. */
  slip: AlgSlip | null;
}

/**
 * Walk `held` move by move against one angle of one variant, keeping the
 * group reduction of the prefix. The prefix fits while its groups equal the
 * algorithm's leading groups (the last one possibly a part: L' while L2 is
 * due). Returns where it first stopped fitting: the group that left the
 * algorithm (or the part it was in), what was turned then (`next`), and how
 * many groups it had followed.
 */
function walk(A: readonly Group[], held: readonly string[]): { matched: number; diverge: { gi: number; played: Group; next: Group } | null } {
  const a0 = leadingU(A);
  const end = lastGroup(A);
  const atEnd = (gi: number) => gi === a0 || gi === end;
  const st: Group[] = [];
  let lastPart: { gi: number; group: Group } | null = null;
  for (let i = 0; i < held.length; i++) {
    pushMove(st, held[i], i);
    const R = st.slice(leadingU(st));
    let bad = -1;
    let part: { gi: number; group: Group } | null = null;
    for (let k = 0; k < R.length; k++) {
      const due = A[a0 + k];
      if (due ? fits(R[k], due, atEnd(a0 + k)) : onlyU(R[k])) continue;
      if (due && k === R.length - 1 && partOf(atEnd(a0 + k) ? withoutU(R[k]) : R[k], due)) part = { gi: a0 + k, group: R[k] };
      else bad = k;
      break;
    }
    if (bad < 0) {
      lastPart = part;
      continue;
    }
    const d = lastPart ?? { gi: a0 + bad, group: R[bad] };
    // the part was right and something else came: that is what left it
    const next = lastPart && R[bad + 1] && sameGroup(R[bad], lastPart.group) ? R[bad + 1] : R[bad];
    return { matched: d.gi - a0, diverge: { gi: d.gi, played: d.group, next } };
  }
  const R = st.slice(leadingU(st));
  let k = 0;
  while (k < R.length && A[a0 + k] && fits(R[k], A[a0 + k], atEnd(a0 + k))) k++;
  return { matched: k, diverge: null };
}
/** The algorithm's last group that is more than the top. */
const lastGroup = (A: readonly Group[]) => {
  let i = A.length - 1;
  while (i > 0 && onlyU(A[i])) i--;
  return i;
};

/** A face turn (in the variant's own frame) as it would be written at move `token`: `r` and not L where a wide turn stands. */
function written(v: Variant, token: number, turn: string): string {
  const frame = v.frames[token] ?? v.frames.at(-1)!;
  const letter = (Object.keys(frame.face) as Face[]).find((f) => frame.face[f] === turn[0]) ?? turn[0];
  return letter + turn.slice(1);
}
/** What was turned where written move `token` was due: a wide turn the wrong way round is still that wide turn. */
function playedAs(v: Variant, token: number, turn: string): string {
  const own = v.turns[0].filter((_, i) => v.tokenOf[i] === token);
  const as = v.tokens[token].replace(/['2]+$/, "");
  return own.length === 1 && own[0][0] === turn[0] ? as + turn.slice(1) : written(v, token, turn);
}
const turnsIn = (g: Group) => Object.entries(g.net).map(([f, n]) => f + SUFFIX[n]);
const rotated = (turns: readonly string[], back: Record<string, string>) => turns.map((t) => back[t[0]] + t.slice(1));
/** A written move as one counts it: turns of the top before the algorithm and rotations are none. */
const stepAt = (v: Variant, token: number): number => {
  const first = v.tokenOf[v.groups[0][leadingU(v.groups[0])]?.from ?? 0];
  return v.tokens.slice(first, token + 1).filter((t) => !isRotation(t)).length;
};

/** A turn of the group that was due was turned another way (L' where L2 stands): that turn left the algorithm, and not the one after it. */
const halfway = (due: Group | undefined, played: Group) => !!due && Object.keys(played.net).some((f) => due.net[f] !== undefined && due.net[f] !== played.net[f]);

/** Where a walk left the algorithm, in written moves. */
function slipOf(v: Variant, y: number, A: readonly Group[], d: { gi: number; played: Group; next: Group }): AlgSlip | null {
  const due = A[d.gi];
  if (!due) return null;
  const differs = (g: Group) => (f: string) => due.net[f] !== undefined && g.net[f] !== due.net[f];
  // done of it: whole turns of a group of two (the R' of an M), then something else
  const missing = Object.keys(due.net).filter(differs(d.played));
  const made = halfway(due, d.played) ? d.played : d.next;
  const face = missing[0] ?? Object.keys(due.net)[0];
  const back = unrotate(y);
  let i = due.from;
  while (i < due.to && v.turns[y][i][0] !== face) i++;
  const token = v.tokenOf[i];
  const wrong = turnsIn(made).filter((t) => due.net[t[0]] === undefined || SUFFIX[due.net[t[0]]] !== t.slice(1));
  return { alg: v.alg, token, right: v.tokens[token], made: rotated(wrong.length ? wrong : turnsIn(made), back).map((t) => playedAs(v, token, t)).join(" ") };
}

/**
 * `held` (cross-down letters) against every variant of the case from each y
 * angle; the best match: a full one, else the most groups followed, then the
 * one the user has chosen (two may be the same turns written in two ways),
 * y = 0, no leading U in the variant, a face-turn-only text.
 */
export function compareAlg(kind: string, name: string, held: readonly string[]): Comparison | null {
  let best: Comparison | null = null;
  let bestScore = -1;
  let where: (() => AlgSlip | null) | null = null;
  const R = reduceGroups(held);
  const r0 = leadingU(R);
  const list = variants(kind, name);
  for (const v of list)
    for (let y = 0; y < 4; y++) {
      const A = v.groups[y];
      const a0 = leadingU(A);
      const end = lastGroup(A);
      // full: the whole reduction equals the algorithm's (undone slips cancel), trailing U free
      let k = 0;
      while (a0 + k < A.length && r0 + k < R.length && fits(A[a0 + k], R[r0 + k], k === 0 || a0 + k === end)) k++;
      const full = A.slice(a0 + k).every(onlyU) && R.slice(r0 + k).every(onlyU);
      const w = walk(A, held);
      const matched = full ? A.length - a0 : w.matched;
      const chosen = v.isDefault || (v === list[0] && !list.some((x) => x.isDefault));
      const c: Comparison = { alg: v.alg, y, chosen, matched, full, at: full || !w.diverge ? null : (halfway(A[w.diverge.gi], w.diverge.played) ? w.diverge.played : w.diverge.next).from, step: null, expected: null, played: null, slip: null };
      const score = (full ? 1e6 : 0) + matched * 1000 + (chosen ? 80 : 0) + (y === 0 ? 40 : 0) + (a0 === 0 ? 20 : 0) + (v.pure ? 10 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = c;
        where = () => {
          if (full || !w.diverge) return null;
          const slip = slipOf(v, y, A, w.diverge);
          // over the end of it
          const step = slip ? stepAt(v, slip.token) : stepAt(v, v.tokens.length - 1) + 1;
          Object.assign(c, { step, expected: slip?.right ?? null, played: slip?.made ?? formatGroup(w.diverge.played, unrotate(y)) });
          return slip;
        };
      }
    }
  if (best && where) best.slip = where();
  return best;
}

// ─── turns taken back, and turns in the middle that are others than written ───

/** So many turns at the beginning and at the end have to be right for the middle to be what went wrong. */
const SAME_ENDS = 3;
const lengthOf = (gs: readonly Group[]) => gs.reduce((n, g) => n + Object.keys(g.net).length, 0);
const flat = (gs: readonly Group[]) => gs.flatMap(turnsIn);
const undone = (turns: readonly string[]) => [...turns].reverse().map((t) => t[0] + SUFFIX[4 - quarters(t)]);
const bare = (gs: readonly Group[]) => {
  let to = gs.length;
  while (to > 0 && onlyU(gs[to - 1])) to--;
  return flat(gs.slice(leadingU(gs), to));
};

/**
 * One of the case's algorithms with other turns in the middle: `r U r' [U R U'
 * R'] r U' r'` for `r U r' [R U R' U'] r U' r'`. The hands know its beginning
 * and its end, so it is this algorithm, remembered wrongly, and no other case,
 * even if the turns happen to be listed for one. Null: nothing like that.
 */
export function wrongMiddle(kind: string, name: string, held: readonly string[]): AlgSlip | null {
  const made = bare(reduceGroups(held));
  let best: { v: Variant; y: number; from: number; to: number; turns: string[]; ends: number; chosen: boolean } | null = null;
  for (const v of variants(kind, name))
    for (let y = 0; y < 4; y++) {
      const right = bare(v.groups[y]);
      // turns of its beginning (end) that can be taken off without anything added are in what was made
      const left = (from: number, to: number) => reduceGroups([...undone(right.slice(0, from)), ...made, ...undone(right.slice(to))]);
      let from = 0;
      while (from < right.length && lengthOf(left(from + 1, right.length)) === made.length - from - 1) from++;
      let to = right.length;
      while (to > from && lengthOf(left(from, to - 1)) === made.length - from - (right.length - to) - 1) to--;
      const ends = from + right.length - to;
      const turns = flat(left(from, to));
      if (from < SAME_ENDS || right.length - to < SAME_ENDS || !turns.length || to === from || turns.length > to - from + 1 || ends < right.length / 2) continue;
      if (!best || ends > best.ends || (ends === best.ends && v.isDefault && !best.chosen)) best = { v, y, from, to, turns, ends, chosen: v.isDefault };
    }
  if (!best) return null;
  const { v, y, from, to, turns } = best;
  const firstTurn = v.groups[0][leadingU(v.groups[0])].from;
  const token = v.tokenOf[firstTurn + from];
  const last = v.tokenOf[firstTurn + to - 1];
  return { alg: v.alg, token, right: v.tokens.slice(token, last + 1).join(" "), made: rotated(turns, unrotate(y)).map((t) => written(v, token, t)).join(" ") };
}

/** Turns of the slip that are told; after them it was only a search. */
const TOLD = 4;
/**
 * A case done with its algorithm, `from … to` (indices in `held`) of it for
 * nothing: which written move was due there, and what was turned instead. Null: not one of the
 * case's algorithms, or taken back to where it began.
 */
export function slipInside(kind: string, name: string, held: readonly string[], from: number, to: number): AlgSlip | null {
  const whole = compareAlg(kind, name, held);
  const v = whole?.full ? variants(kind, name).find((x) => x.alg === whole.alg) : undefined;
  if (!whole || !v) return null;
  const A = v.groups[whole.y];
  const a0 = leadingU(A);
  const done = reduceGroups(held.slice(0, from));
  const before = done.slice(leadingU(done));
  let k = 0;
  while (k < before.length && A[a0 + k] && sameGroup(before[k], A[a0 + k])) k++;
  if (k < before.length - 1 || !before.length || !A[a0 + k]) return null;
  // half of a group done (the R' of an M): the other turn of it is due
  const half = k < before.length ? before[k] : null;
  if (half && !partOf(half, A[a0 + k])) return null;
  const turns = v.turns[whole.y];
  const due = A[a0 + k];
  const face = Object.keys(due.net).find((f) => half?.net[f] !== due.net[f])!;
  let i = due.from;
  while (i < due.to && turns[i][0] !== face) i++;
  // the way there, without the way back
  let made: string[] = [];
  for (let e = from; e <= to; e++) {
    const now = flat(reduceGroups(held.slice(from, e + 1)));
    if (now.length > made.length) made = now;
  }
  const goesOn = (at: number) => {
    let n = 0;
    while (n < made.length && made[n] === turns[at + n]) n++;
    return n;
  };
  // the right ones before the first wrong one were no mistake
  const right = goesOn(i);
  if (right && right < made.length) [i, made] = [i + right, made.slice(right)];
  const token = v.tokenOf[i];
  if (token === undefined) return null;
  const slip = { alg: v.alg, token, right: v.tokens[token] };
  const skipped = right ? 0 : goesOn(i + 1);
  if (skipped > 1) return { ...slip, made: v.tokens.slice(token + 1, v.tokenOf[i + skipped] + 1).join(" "), leftOut: true };
  const text = rotated(made.slice(0, TOLD), unrotate(whole.y)).map((t, n) => (n ? written(v, token, t) : playedAs(v, token, t))).join(" ");
  // nothing wrong in it: turned (or half of a slice), and back again
  return due.net[made[0][0]] !== undefined && SUFFIX[due.net[made[0][0]]] === made[0].slice(1) ? { ...slip, made: text, back: true } : { ...slip, made: text };
}

const EPLL = new Set(["Ua", "Ub", "H", "Z"]);
/**
 * The algorithms a last layer in two looks begins with: the short ones for the
 * edges of an OLL, the usual ones for the corners of a PLL. After any other one
 * the edges (corners) may be right as well, by chance: then it was the wrong
 * case, and not a way of doing it.
 */
const FIRST_LOOK = { oll: new Set(["OLL 43", "OLL 44", "OLL 45"]), pll: new Set(["T", "Y", "Ja", "Jb"]) };

export interface LastLayerInput {
  kind: "oll" | "pll";
  /** The unit's case (a real one). */
  caseName: string;
  /** The case was done with its algorithm, after this many setup moves (null: not done). */
  setup: number | null;
  /** Raw move list. */
  moves: readonly string[];
  /** Held letters of the raw moves. */
  held: (i: number) => string;
  /** State after i moves (physical). */
  state: (i: number) => State;
  frame: Frame;
  /** The unit's first move, and the raw index of its stage's boundary (without PLL's AUF stage). */
  s: number;
  e: number;
  /** The physical top face (opposite the cross). */
  topFace: string;
}

export interface LastLayerResult {
  issue: AlgIssue;
  /** Gaps from+1 … to belong to the mistake; null: nothing marked. */
  span: { from: number; to: number } | null;
  /** The first move of the final, clean algorithm. */
  finalFirst: number | null;
}

/**
 * The turns were a whole algorithm of another case. Was it still the case's own
 * one, gone wrong? "You did the other case" sends the user to tell two cases
 * apart, so it needs the algorithm chosen for the other one; a mere listed one
 * is a coincidence where the case's own explains the turns as well: it was
 * followed further than the other before the first turn back, or it is all
 * there but for the middle.
 */
function ownAlgorithm(kind: "oll" | "pll", caseName: string, first: readonly string[], didName: string, other: Comparison, middle: boolean): boolean {
  const own = compareAlg(kind, caseName, first);
  const reached = (alg: string, name: string) => Math.max(...variants(kind, name).filter((v) => v.alg === alg).flatMap((v) => v.groups.map((g) => walk(g, first).matched)));
  const groups = own ? variants(kind, caseName).find((v) => v.alg === own.alg)!.groups[0].length : 0;
  if (own && own.matched * 2 >= groups && own.matched > reached(other.alg, didName)) return true;
  return !other.chosen && middle;
}

/** What went wrong in an OLL / PLL whose moves did not end in its case's algorithm, or did after a false start. */
export function classifyLastLayer(x: LastLayerInput): LastLayerResult {
  const { kind, caseName, s, e, moves, held, state, frame, topFace } = x;
  let k = 0;
  while (s + k <= e && moves[s + k][0] === topFace) k++;
  const a = s + k;
  const H = (from: number, to: number) => {
    const out: string[] = [];
    for (let i = from; i <= to; i++) out.push(held(i));
    return out;
  };
  const recog = (st: State) => {
    const v = view(st, frame);
    return kind === "pll" ? recognizePll(v) : recognizeOll(v);
  };
  const clean = (st: State) => {
    const v = view(st, frame);
    return checks.f2lSolved(v) && (kind === "oll" || checks.topOriented(v));
  };
  const cps: number[] = [];
  for (let i = a; i < e; i++) if (clean(state(i + 1)) && reduceGroups(H(s, i)).some((g) => !onlyU(g))) cps.push(i);

  let finalFirst: number | null = null;
  let finalCase: string | undefined;
  for (let j = cps.length - 1; j >= 0 && finalFirst === null; j--) {
    const c = cps[j];
    const m = recog(state(c + 1));
    if (!m) continue;
    if (compareAlg(kind, m.id, H(c + 1, e))?.full) {
      let f = c + 1;
      while (f <= e && moves[f][0] === topFace) f++;
      finalFirst = f;
      finalCase = m.id;
    }
  }
  const restart = x.setup !== null && x.setup > k;
  if (restart) finalFirst = s + x.setup!;
  const end = finalFirst ?? e;
  const withFinal = <T extends object>(o: T) => (finalCase && !restart ? { ...o, finalCase } : o);

  const first = cps.length ? H(s, cps[0]) : null;
  const middle = first ? wrongMiddle(kind, caseName, first) : null;
  if (first) {
    const c1 = cps[0];
    const did = recog(applyMoves(solvedState(), invert(parseAlg(moves.slice(s, c1 + 1).join(" ")))));
    const as = did && compareAlg(kind, did.id, first);
    if (did && did.id === caseName && as?.full)
      return { issue: withFinal({ kind: "wrongSide" as const, atMove: a, cleanAt: c1 }), span: { from: a, to: end }, finalFirst };
    if (did && did.id !== caseName && as?.full && !ownAlgorithm(kind, caseName, first, did.id, as, !!middle)) {
      const twoLook =
        FIRST_LOOK[kind].has(did.id) &&
        (kind === "pll"
          ? (() => {
              const at = recog(state(c1 + 1));
              return !!at && EPLL.has(at.id) && !EPLL.has(caseName);
            })()
          : checks.topEdgesOriented(view(state(c1 + 1), frame)) && !checks.topEdgesOriented(view(state(s), frame)));
      if (twoLook) return { issue: { kind: "twoLook", did: did.id, cleanAt: c1 }, span: null, finalFirst };
      return {
        issue: withFinal({ kind: "misrecognition" as const, did: did.id, was: caseName, atMove: a, cleanAt: c1 }),
        span: { from: a, to: end },
        finalFirst,
      };
    }
  }
  const upTo = restart ? s + x.setup! - 1 : (cps[0] ?? e);
  const cmp = compareAlg(kind, caseName, H(s, upTo));
  if (middle) {
    // `atMove`: the first of the turns that are not in it
    const v = variants(kind, caseName).find((o) => o.alg === middle.alg)!;
    const w = [0, 1, 2, 3].map((y) => walk(v.groups[y], first!)).sort((p, q) => q.matched - p.matched)[0];
    const atMove = s + (w.diverge?.next.from ?? a - s);
    return {
      issue: withFinal({ kind: "execution" as const, alg: middle.alg, step: stepAt(v, middle.token), expected: middle.right, played: middle.made, atMove, slip: middle, ...(restart ? { restart: true as const } : {}) }),
      span: { from: Math.max(s, atMove - 1), to: end },
      finalFirst,
    };
  }
  if (!cmp || cmp.matched === 0 || cmp.at === null || cmp.step === null) return { issue: { kind: "unknown", atMove: a }, span: { from: a, to: end }, finalFirst };
  const atMove = s + cmp.at;
  return {
    issue: withFinal({
      kind: "execution" as const,
      alg: cmp.alg,
      step: cmp.step,
      expected: cmp.expected ?? "",
      played: cmp.played ?? "",
      atMove,
      ...(cmp.slip ? { slip: cmp.slip } : {}),
      ...(restart ? { restart: true as const } : {}),
    }),
    span: { from: Math.max(s, atMove - 1), to: end },
    finalFirst,
  };
}
