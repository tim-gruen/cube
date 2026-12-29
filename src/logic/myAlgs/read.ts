/**
 * What one solve says about the algorithms its solver uses: every pair, OLL and
 * PLL with its case, the turns it was done with (turns.ts), and how they were
 * held, in the letters they were made in (gyroscope: logic/heldTrack).
 *
 * Nothing here looks at the algorithm sets: the same solve says the same on
 * every computer, whatever was chosen or added there.
 *
 * Pure.
 */

import { type Grip, IDENTITY_GRIP, rotateGrip } from "@wodzik/cubecore/bluetooth";
import { FRAMES, type Face, type Frame, type State, applyMove, applyMoves, checks, invert, parseAlg, solvedState, toFaceTurns, view } from "@wodzik/cubecore/core";
import { type F2LSlot, recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import { bundledCases } from "../../services/algorithmStore";
import type { SolveRecord } from "../../types/solve";
import { heldMove } from "../algDrill/hold";
import { heldSlot } from "../f2lPatterns/held";
import { isRealCase, recognizeAdvanced, solveCases } from "../solveCases";
import { heldDisplay, heldTokens } from "../solveRotations";
import type { StageBoundary } from "../stageDetection/types";
import { frameForBottom } from "../trainerCatalog";
import { keyOfAlg, llKey, pairKey, turnGroups } from "./turns";

export type AlgKind = "f2l" | "af2l" | "oll" | "pll";
/** Goes up when a solve is read differently: what was kept is read again. */
export const USE_VERSION = 2;

/** A case, done once. */
export interface AlgUse {
  kind: AlgKind;
  name: string;
  /** Pairs: where the slot was in the hands as the algorithm began (a set names its slots that way). Absent: not known (no gyroscope). */
  slot?: F2LSlot;
  /** Advanced F2L: the set's subgroup, where the piece was stuck as it was held. */
  stuck?: string;
  /** The turns (turns.ts). */
  key: string;
  /** As it was held, without turns of the top around it. Absent: not known. */
  held?: string;
  /** Turns were made and taken back. */
  slip?: true;
  /** Last layer: two known algorithms on purpose, the edges first and then the corners (OLL), or the other way round (PLL). */
  two?: true;
  /** Last layer: on the way it was another case, and not on purpose: something went wrong, and what was left was solved. Looks the same for an algorithm that is made of two; if the set has it, it is that. */
  wrong?: true;
}

const SLOTS: F2LSlot[] = ["FR", "FL", "BL", "BR"];
/** Fewer turns than this between two moments with the F2L done are no algorithm. */
const ALGORITHM = 4;
const PREVIOUS: Record<string, string> = { "f2l-1": "cross", "f2l-2": "f2l-1", "f2l-3": "f2l-2", "f2l-4": "f2l-3", oll: "f2l-4", pll: "oll" };

/** How the cube was held before each turn, and at the end. */
function gripsOf(record: Pick<SolveRecord, "moves" | "startRotation" | "rotations">): Grip[] | null {
  if (record.startRotation === undefined) return null;
  const out: Grip[] = [];
  let grip = rotateGrip(IDENTITY_GRIP, record.startRotation);
  let k = 0;
  const rs = record.rotations ?? [];
  for (let i = 0; i <= record.moves.length; i++) {
    while (k < rs.length && rs[k].after <= i) grip = rotateGrip(grip, rs[k++].move);
    out.push(grip);
  }
  return out;
}

const isTop = (token: string) => /^U(2'?|')?$/.test(token);
const isLevelTurn = (token: string) => /^y(2'?|')?$/.test(token);
/** Without what the solver did before and after the algorithm: turning the top, or the whole cube around it. */
export function trimHeld(tokens: readonly string[]): string[] {
  let from = 0;
  let to = tokens.length;
  while (from < to && (isTop(tokens[from]) || isLevelTurn(tokens[from]))) from++;
  // (tipped over, U is not the top)
  const top = (n: number) => isTop(tokens[n]) && toFaceTurns(tokens.slice(from, n).join(" ")).frame.face.U === "U";
  while (to > from && (/^[xyz]/.test(tokens[to - 1]) || top(to - 1))) to--;
  return tokens.slice(from, to);
}

/** `record`: as it was held (services/solveTracks heldSolve). */
export function usesOf(record: SolveRecord, boundaries: readonly StageBoundary[]): AlgUse[] {
  const cases = solveCases(record, "CFOP", boundaries);
  const cross = boundaries.find((b) => b.stage === "cross")?.detail as Face | undefined;
  if (!cross) return [];
  const frame = frameForBottom(cross);
  const tokens = heldTokens(record);
  const grips = gripsOf(record);
  const moves = record.moves.map((m) => m.move);
  const out: AlgUse[] = [];
  for (const [stage, before] of Object.entries(PREVIOUS)) {
    const c = cases[stage];
    if (!isRealCase(c) || c.kind === "cmll") continue;
    const to = boundaries.find((b) => b.stage === stage)?.moveIndex;
    const start = boundaries.find((b) => b.stage === before)?.moveIndex;
    if (to === undefined || start === undefined) continue;
    const from = start + 1 + (c.after ?? 0);
    const turns = moves.slice(from, to + 1).map((m) => heldMove(m, frame));
    const last = stage === "oll" || stage === "pll";
    if (!last && !c.slot) continue;
    // Seen in the middle of a turn that had the cross apart: not a case anybody looked at.
    if (c.after && !isWhole(stateAfter(record, moves, start + 1), stateAfter(record, moves, from), frame)) continue;
    const key = last ? llKey(turns) : pairKey(turns, c.slot!);
    if (!key) continue;
    const use: AlgUse = { kind: c.kind, name: c.name, key };
    if (tokens && grips) {
      const text = trimHeld(heldDisplay(tokens, from, to)).join(" ");
      if (text) use.held = text;
      if (!last) {
        // The slot whose letters the turns are in, as far as they say it: a turn of the cube in the middle moves it.
        const held = SLOTS.find((s) => keyOfAlg(text, s) === key) ?? slotInHands(c.slot!, frame, grips, from, to);
        if (held) use.slot = held;
      }
    }
    if (c.kind === "af2l") {
      // The set is named by how the cube is held: looked up again from there.
      const as = use.slot && FRAMES.find((f) => heldSlot(c.slot!, frame, f) === use.slot);
      const found = as && recognizeAdvanced(view(stateAfter(record, moves, from), as), use.slot!);
      if (!found) continue;
      use.name = found.name;
      use.stuck = found.subgroup;
    }
    if (madeOf(turnGroups(turns)) < madeOf(turnsAsMade(turns))) use.slip = true;
    const by = last && inTwo(record, moves, turns, from, frame, c.kind as "oll" | "pll");
    if (by) use[by] = true;
    out.push(use);
  }
  return out;
}

/** Around the vertical only: in the middle of an algorithm the cube may be tipped (r, x). */
function slotInHands(slot: F2LSlot, frame: Frame, grips: readonly Grip[], from: number, to: number): F2LSlot | null {
  for (let i = to; i >= from; i--) {
    const held = heldSlot(slot, frame, grips[i] as unknown as Frame);
    if (held) return held;
  }
  return null;
}

type Net = { net: Record<string, number> };
const quarters = (n: number) => (n === 2 ? 2 : 1);
/** Quarter turns. */
const madeOf = (gs: readonly Net[]) => gs.reduce((sum, g) => sum + Object.values(g.net).reduce((a, n) => a + quarters(n), 0), 0);
/** Without the turns of the top around them, each by itself. */
function turnsAsMade(turns: readonly string[]): Net[] {
  let from = 0;
  let to = turns.length;
  while (from < to && turns[from][0] === "U") from++;
  while (to > from && turns[to - 1][0] === "U") to--;
  return turns.slice(from, to).map((m) => ({ net: { [m[0]]: m.includes("2") ? 2 : 1 } }));
}

function stateAfter(record: SolveRecord, moves: readonly string[], count: number): State {
  let s: State = applyMoves(solvedState(), record.scramble);
  for (let i = 0; i < count; i++) for (const m of parseAlg(moves[i])) s = applyMove(s, m);
  return s;
}
/** The cross and the pairs that were in still are. */
function isWhole(before: State, now: State, frame: Frame): boolean {
  const v = view(now, frame);
  if (!checks.crossSolved(v)) return false;
  const pairs = checks.solvedPairs(v);
  return checks.solvedPairs(view(before, frame)).every((p) => pairs.includes(p));
}

/** PLLs that only move edges. */
const EDGES_ONLY = new Set(["Ua", "Ub", "H", "Z"]);

/**
 * Whether it was another case of the same step on the way (an OLL: the F2L
 * whole again; a PLL: the top one colour as well), and then why: the first
 * algorithm is one the bundled set has and leaves only the corners (OLL) or
 * only the edges (PLL), which is how one does a case one has not learnt, or
 * not. `turns`: from `from` to the end, with the cross down.
 */
function inTwo(record: SolveRecord, moves: readonly string[], turns: readonly string[], from: number, frame: Frame, kind: "oll" | "pll"): "two" | "wrong" | null {
  const start = stateAfter(record, moves, from);
  let s = start;
  let made = 0;
  let left = turns.filter((m) => m[0] !== "U").length;
  for (let i = 0; i < turns.length; i++) {
    for (const m of parseAlg(moves[from + i])) s = applyMove(s, m);
    if (turns[i][0] === "U") continue;
    made++;
    left--;
    if (made < ALGORITHM || left < ALGORITHM) continue;
    const now = view(s, frame);
    if (!checks.f2lSolved(now) || (kind === "pll" && !checks.topOriented(now))) continue;
    const first = turns.slice(0, i + 1);
    const helped = kind === "oll" ? checks.topEdgesOriented(now) && !checks.topEdgesOriented(view(start, frame)) : EDGES_ONLY.has(recognizePll(now)?.id ?? "") && !EDGES_ONLY.has(recognizePll(view(start, frame))?.id ?? "");
    return helped && isKnown(kind, first) ? "two" : "wrong";
  }
  return null;
}
/** The bundled set has these turns. (Not the user's own: the same solve has to say the same everywhere.) */
function isKnown(kind: "oll" | "pll", turns: readonly string[]): boolean {
  const s = applyMoves(solvedState(), invert(parseAlg(turns.join(" "))));
  const name = (kind === "oll" ? recognizeOll(s) : recognizePll(s))?.id;
  const key = llKey(turns);
  return !!bundledCases(kind).find((c) => c.name === name)?.algList.some((v) => keyOfAlg(v.alg) === key);
}
