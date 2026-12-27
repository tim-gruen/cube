/**
 * A good solution of a pair, the way a person would do it: the recommended
 * algorithm of the case for that slot (cases.ts) with the U turn before it,
 * counted in the turns a cube reports. The fewest turns possible would be no
 * fair measure: nobody turns those.
 *
 * Six in ten pairs at the start of an F2L have a piece stuck in another slot
 * and are none of the 41 cases. Those are taken out first (a U turn, out, U,
 * back in: the everyday way), then solved as the case that makes, whichever
 * is shortest together. Slots already filled are never opened for it.
 *
 * There are many good ways. `clearlyBetter` says when one may be shown against
 * the solver's own: only when it saves turns AND is easier to turn, however
 * the own one was held. When in doubt the own way is fine.
 *
 * Pure; states are seen with the cross on D (`view`).
 */

import { type Move, type State, applyMove, applyMoves, checks, formatAlg, formatMove, invert, parseAlg, simplify, toFaceTurns } from "@wodzik/cubecore/core";
import { type F2LSlot, recognizeF2L } from "@wodzik/cubecore/cfop";
import { algEffort, turnedTokens } from "../crossCoach/algEffort";
import { pairText } from "../insights/f2lAlgs";
import { slotContents } from "../insights/pairMistakes";
import { moveOf } from "../lookahead/turns";
import { F2L_WAYS } from "./cases";
import { pairAt } from "./where";

export interface Good {
  /** "F2L 25"; null: a piece was stuck in another slot. */
  caseId: string | null;
  /** Letters with the cross down. */
  tokens: string[];
  turns: number;
  /** As it is turned, with rotations and wide turns ("U f R f'"). */
  written: string;
}

const U = ["U", "U2", "U'"];
const AUFS = ["", ...U];
/** Out and in again with a turn of the top between: both sides a slot can be opened to. */
const OUT: Record<F2LSlot, readonly (readonly [string, string])[]> = {
  FR: [["R", "R'"], ["F'", "F"]],
  FL: [["L'", "L"], ["F", "F'"]],
  BR: [["R'", "R"], ["B", "B'"]],
  BL: [["L", "L'"], ["B'", "B"]],
};

/** The face turns the cube reports. */
const facesOf = (written: string): Move[] => simplify(toFaceTurns(written).moves);

/** An algorithm with a U turn before it, as it is turned: "y R' U' R" after U' is "y U' R' U' R", "d R' U R" after U' is "y' R' U R". */
export function withAuf(auf: string, alg: string): string {
  const tokens = turnedTokens(alg);
  let i = 0;
  while (tokens[i]?.[0] === "y") i++;
  const before = auf ? parseAlg(auf) : [];
  while (tokens[i]?.[0] === "U") before.push(...parseAlg(tokens.splice(i, 1)[0]));
  // d is U and a y': with another U before it the two would be shown, and turned, as one too many
  if (before.length && tokens[i]?.[0] === "d") {
    const d = tokens.splice(i, 1)[0].slice(1);
    before.push(...parseAlg(`U${d}`));
    tokens.splice(i++, 0, { "": "y'", "'": "y", "2": "y2" }[d]!);
  }
  tokens.splice(i, 0, ...simplify(before).map(formatMove));
  return tokens.join(" ");
}

/**
 * How many turns that is for the one who reads it: turning the whole cube is
 * none, a slice (M) is one, though the cube reports two for it.
 */
export const writtenTurns = (written: string): number => written.split(/\s+/).filter((t) => t && !/^[xyz]/.test(t)).length;

/**
 * Pieces of an algorithm put behind each other, as it is then turned: "F F" is
 * F2, "R' R" nothing, also for turns of the top with a y between them. Else
 * more turns are shown than are counted.
 */
export function joinWritten(parts: readonly string[]): string {
  const out: string[] = [];
  for (const t of parts.join(" ").split(/\s+/).filter(Boolean)) {
    let i = out.length - 1;
    while (t[0] === "U" && out[i]?.[0] === "y") i--;
    if (out[i]?.[0] !== t[0]) {
      out.push(t);
      continue;
    }
    const n = (quarters(out[i]) + quarters(t)) % 4;
    out.splice(i, 1, ...(n ? [t[0] + ["", "", "2", "'"][n]] : []));
  }
  return out.join(" ");
}

interface Way {
  written: string;
  moves: Move[];
}
const wayCache = new Map<string, Way | null>();
/** The recommended way from exactly here. `at`: what tells the four positions of the top apart. */
function recommended(v: State, slot: F2LSlot, caseId: string, at: string): Way | null {
  const key = `${slot}|${caseId}|${at}`;
  let way = wayCache.get(key);
  if (way === undefined) {
    way = null;
    for (const auf of AUFS) {
      const written = withAuf(auf, F2L_WAYS[slot][caseId][0]);
      const moves = facesOf(written);
      if (!checks.pairSolved(applyMoves(v, formatAlg(moves)), slot)) continue;
      way = { written, moves };
      break;
    }
    wayCache.set(key, way);
  }
  return way;
}

/** The slots other than its own a piece of the pair is stuck in. */
function stuckIn(v: State, slot: F2LSlot): F2LSlot[] {
  const c = slotContents(v);
  return checks.SLOTS.filter((s) => s !== slot && (c[s].corner === slot || c[s].edge === slot));
}

function find(v: State, slot: F2LSlot, depth: number): { caseId: string | null; moves: Move[]; written: string } | null {
  const m = recognizeF2L(v, slot);
  if (m === "solved") return { caseId: null, moves: [], written: "" };
  if (m) {
    const way = recommended(v, slot, m.id, m.preAuf);
    return way && { caseId: m.id, ...way };
  }
  if (depth === 0) return null;
  const solved = checks.solvedPairs(v);
  let best: Way | null = null;
  for (const from of stuckIn(v, slot)) {
    // stuck in a finished slot cannot be: its own pieces are there
    for (const pre of AUFS) {
      const a = pre ? applyMove(v, moveOf(pre)) : v;
      for (const [out, back] of OUT[from])
        for (const u of U) {
          const s = applyMove(applyMove(applyMove(a, moveOf(out)), moveOf(u)), moveOf(back));
          if (!solved.every((p) => checks.pairSolved(s, p))) continue;
          const rest = find(s, slot, depth - 1);
          if (!rest) continue;
          const moves = simplify([...(pre ? [moveOf(pre)] : []), moveOf(out), moveOf(u), moveOf(back), ...rest.moves]);
          if (!best || moves.length < best.moves.length) best = { moves, written: joinWritten([pre, out, u, back, rest.written]) };
        }
    }
  }
  return best && { caseId: null, ...best };
}

/** The position a case is, in a slot, everything else done; null: no such case. */
export function positionOf(caseId: string, slot: F2LSlot, solved: State): State | null {
  const way = F2L_WAYS[slot][caseId]?.[0];
  return way ? applyMoves(solved, formatAlg(invert(facesOf(way)))) : null;
}

/** By slot, the filled slots, and where the pair's pieces are: a solution depends on nothing else. */
const goodCache = new Map<number, Good | null>();
/** Null: not a position with the cross done, or the pair is in. The answer is shared: not to be changed. */
export function goodSolution(v: State, slot: F2LSlot): Good | null {
  if (!checks.crossSolved(v) || checks.pairSolved(v, slot)) return null;
  const at = pairAt(v, slot);
  if (!at) return null;
  const filled = checks.SLOTS.reduce((a, s, i) => a | (checks.pairSolved(v, s) ? 1 << i : 0), 0);
  const key = ((checks.SLOTS.indexOf(slot) * 16 + filled) * 24 + at.corner) * 24 + at.edge;
  let good = goodCache.get(key);
  if (good === undefined) goodCache.set(key, (good = solutionOf(v, slot)));
  return good;
}
function solutionOf(v: State, slot: F2LSlot): Good | null {
  try {
    const f = find(v, slot, 1) ?? find(v, slot, 2);
    return f && { caseId: f.caseId, tokens: formatAlg(f.moves).split(" ").filter(Boolean), turns: f.moves.length, written: f.written };
  } catch {
    return null;
  }
}

/** Whether these turns solve the pair and leave the cross and the other pairs as they were. */
export function solves(v: State, slot: F2LSlot, tokens: readonly string[]): boolean {
  const s = applyMoves(v, tokens.join(" "));
  return checks.crossSolved(s) && checks.pairSolved(s, slot) && checks.solvedPairs(v).every((p) => checks.pairSolved(s, p));
}

/** Turns a better way has to save. */
export const SAVES = 2;
/** … and how much easier it has to be (crossCoach/effort: one R is about 1). Measured in cases.test.ts. */
export const EASIER = 2;

/** Side turns after the whole cube is turned by y. */
const Y: Record<string, string> = { F: "R", R: "B", B: "L", L: "F" };
export const turnedBy = (tokens: readonly string[], y: number): string[] => (y ? turnedBy(tokens.map((t) => (Y[t[0]] ?? t[0]) + t.slice(1)), y - 1) : [...tokens]);

/** Letters by where they are after the core went round with a wide f, or r: what was up is then right, or behind. */
const AROUND: Record<string, Record<string, string>> = {
  z: { U: "R", R: "D", D: "L", L: "U", F: "F", B: "B" },
  x: { F: "U", U: "B", B: "D", D: "F", R: "R", L: "L" },
};
/** The same turns read as wide ones: B U B' is f R f', L F L' is r U r'. */
function wide(tokens: readonly string[], from: "B" | "L"): string {
  const [axis, name] = from === "B" ? ["z", "f"] : ["x", "r"];
  let at: Record<string, string> = { U: "U", D: "D", R: "R", L: "L", F: "F", B: "B" };
  return tokens
    .map((t) => {
      const held = at[t[0]];
      if (held !== from) return held + t.slice(1);
      for (let i = quarters(t); i > 0; i--) at = Object.fromEntries(Object.entries(at).map(([k, l]) => [k, AROUND[axis][l]]));
      return name + t.slice(1);
    })
    .join(" ");
}
const quarters = (t: string) => (t.endsWith("2") ? 2 : t.endsWith("'") ? 3 : 1);

/**
 * How easy face turns are at best: a cube reports B U B' whether it was
 * turned so, as f R f' or after a y as R U R'. The easiest reading counts.
 */
export function easiestReading(tokens: readonly string[]): number {
  let least = Infinity;
  for (let y = 0; y < 4; y++) {
    const ts = turnedBy(tokens, y);
    for (const alg of [ts.join(" "), wide(ts, "B"), wide(ts, "L")]) least = Math.min(least, algEffort(alg));
  }
  return least;
}

const fineCache = new Map<string, Set<string>>();
/** Every way listed for the case, from every side, as f2lAlgs' text. */
function fineWays(caseId: string): Set<string> {
  let set = fineCache.get(caseId);
  if (!set) {
    set = new Set();
    for (const ways of Object.values(F2L_WAYS))
      for (const alg of ways[caseId]) {
        const tokens = formatAlg(facesOf(alg)).split(" ");
        for (let y = 0; y < 4; y++) set.add(pairText(turnedBy(tokens, y)));
      }
    fineCache.set(caseId, set);
  }
  return set;
}

let allFine: Set<string> | null = null;
/** Whether these turns are a way the app itself lists, from whatever side: what was taught is never a mistake. */
export function isListed(text: string): boolean {
  if (!allFine) {
    allFine = new Set();
    for (const id of Object.keys(F2L_WAYS.FR)) for (const t of fineWays(id)) allFine.add(t);
  }
  return allFine.has(text);
}

/** Without turns in it that cancel each other: with those it is not the way it amounts to. */
function asWritten(own: readonly string[]): boolean {
  let [a, b] = [0, own.length];
  while (a < b && own[a][0] === "U") a++;
  while (b > a && own[b - 1][0] === "U") b--;
  return pairText(own).split(" ").filter(Boolean).length >= b - a;
}

/** Whether `good` may be shown as better than these turns, which solve the pair too. */
export function clearlyBetter(good: Good, own: readonly string[]): boolean {
  if (own.length - good.turns < SAVES) return false;
  if (good.caseId && fineWays(good.caseId).has(pairText(own)) && asWritten(own)) return false;
  return easiestReading(own) - algEffort(good.written) >= EASIER;
}
