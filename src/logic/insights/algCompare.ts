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

import { type Frame, type State, applyMoves, checks, invert, parseAlg, solvedState, toFaceTurns, view } from "@wodzik/cubecore/core";
import { recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { type CaseKind } from "../solveCases";
import { drillCase } from "../caseStats";
import { algorithmsVersion } from "../../services/algOverlayStore";
import type { AlgIssue } from "./types";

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
      const base = toFaceTurns(alg).moves.map((m) => `${String(m.family)}${FACE_TURN_SUFFIX[m.amount] ?? ""}`);
      const turns = [base];
      for (let k = 1; k < 4; k++) turns.push(turns[k - 1].map((m) => Y[m[0]] + m.slice(1)));
      out.push({ alg: a.alg, pure: /^[URFDLB2' ]*$/.test(alg.trim()), isDefault: !!a.isDefault, turns, groups: turns.map((t) => reduceGroups(t)) });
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
  /** Groups of the algorithm (after its leading U) followed before it diverged. */
  matched: number;
  /** The whole algorithm was played (anything after it only U turns). */
  full: boolean;
  /** Index (into the compared moves) of the first move that left the algorithm; null: never left it. */
  at: number | null;
  /** 1-based written move of the algorithm where it left it. */
  step: number | null;
  expected: string | null;
  played: string | null;
}

/**
 * Walk `held` move by move against one angle of one variant, keeping the
 * group reduction of the prefix. The prefix fits while its groups equal the
 * algorithm's leading groups (the last one possibly a part: L' while L2 is
 * due). Returns where it first stopped fitting: the group that left the
 * algorithm (or the part it was in), and how many groups it had followed.
 */
function walk(A: readonly Group[], held: readonly string[]): { matched: number; diverge: { gi: number; played: Group } | null } {
  const a0 = leadingU(A);
  const st: Group[] = [];
  let lastPart: { gi: number; group: Group } | null = null;
  for (let i = 0; i < held.length; i++) {
    pushMove(st, held[i], i);
    const R = st.slice(leadingU(st));
    let bad = -1;
    let part: { gi: number; group: Group } | null = null;
    for (let k = 0; k < R.length; k++) {
      const due = A[a0 + k];
      if (due ? sameGroup(R[k], due) : onlyU(R[k])) continue;
      if (due && k === R.length - 1 && partOf(R[k], due)) part = { gi: a0 + k, group: R[k] };
      else bad = k;
      break;
    }
    if (bad < 0) {
      lastPart = part;
      continue;
    }
    const d = lastPart ?? { gi: a0 + bad, group: R[bad] };
    return { matched: d.gi - a0, diverge: { gi: d.gi, played: d.group } };
  }
  const R = st.slice(leadingU(st));
  let k = 0;
  while (k < R.length && A[a0 + k] && sameGroup(R[k], A[a0 + k])) k++;
  return { matched: k, diverge: null };
}

/**
 * `held` (cross-down letters) against every variant of the case from each y
 * angle; the best match: a full one, else the most groups followed, then
 * y = 0, no leading U in the variant, a face-turn-only text, the default.
 */
export function compareAlg(kind: string, name: string, held: readonly string[]): Comparison | null {
  let best: Comparison | null = null;
  let bestScore = -1;
  const R = reduceGroups(held);
  const r0 = leadingU(R);
  for (const v of variants(kind, name))
    for (let y = 0; y < 4; y++) {
      const A = v.groups[y];
      const a0 = leadingU(A);
      // full: the whole reduction equals the algorithm's (undone slips cancel), trailing U free
      let k = 0;
      while (a0 + k < A.length && r0 + k < R.length && sameGroup(A[a0 + k], R[r0 + k])) k++;
      const full = A.slice(a0 + k).every(onlyU) && R.slice(r0 + k).every(onlyU);
      const w = walk(A, held);
      const matched = full ? A.length - a0 : w.matched;
      let step: number | null = null;
      let expected: string | null = null;
      let played: string | null = null;
      if (!full && w.diverge) {
        const before = A.slice(a0, w.diverge.gi);
        step = before.reduce((n, g) => n + Object.keys(g.net).length, 0) + 1;
        const back = y === 0 ? undefined : unrotate(y);
        expected = A[w.diverge.gi] ? formatGroup(A[w.diverge.gi], back) : null;
        played = formatGroup(w.diverge.played, back);
      }
      const c: Comparison = { alg: v.alg, y, matched, full, at: full || !w.diverge ? null : w.diverge.played.from, step, expected, played };
      const score = (full ? 1e6 : 0) + matched * 1000 + (y === 0 ? 40 : 0) + (a0 === 0 ? 20 : 0) + (v.pure ? 10 : 0) + (v.isDefault ? 1 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
  return best;
}

const EPLL = new Set(["Ua", "Ub", "H", "Z"]);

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

  if (cps.length) {
    const c1 = cps[0];
    const did = recog(applyMoves(solvedState(), invert(parseAlg(moves.slice(s, c1 + 1).join(" ")))));
    if (did && did.id !== caseName && compareAlg(kind, did.id, H(s, c1))?.full) {
      const twoLook =
        kind === "pll"
          ? (() => {
              const at = recog(state(c1 + 1));
              return !!at && EPLL.has(at.id) && !EPLL.has(caseName);
            })()
          : checks.topEdgesOriented(view(state(c1 + 1), frame)) && !checks.topEdgesOriented(view(state(s), frame));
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
      ...(restart ? { restart: true as const } : {}),
    }),
    span: { from: Math.max(s, atMove - 1), to: end },
    finalFirst,
  };
}
