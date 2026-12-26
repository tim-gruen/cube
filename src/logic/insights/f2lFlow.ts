/**
 * F2L as a flow: the gap before each pair, the longest stop inside it, and
 * why a gap was long, as far as the solve can prove it. For this user the
 * gaps are the largest cost (docs/coach/01-research.md §2.2), so they are
 * shown one by one; a cause is only named when the data shows it:
 *
 * - "rotation": the cube was turned in the gap (gyroscope, SolveFacts.rotation);
 * - "back": a piece of the pair sat in a slot at the back as the cube was
 *   HELD then. Needs the recorded rotations: without them nobody knows which
 *   slot was at the back, and the cause is "stuck";
 * - "stuck": a piece of the pair sat in a slot (another pair's, or its own
 *   the wrong way), where one of its stickers is out of sight;
 * - "last": it was the only pair left, so there was nothing to choose;
 * - "secondLook": after only top-layer turns the solver stopped again
 *   (a stop inside the pair, not before it).
 *
 * No cause means none could be shown, and the texts then say none.
 *
 * Pure.
 */

import { type Face, type Frame, type State, applyMove, applyMoves, checks, parseAlg, solvedState, toFaceTurns, view } from "@wodzik/cubecore/core";
import type { SolveRecord } from "../../types/solve";
import type { StageBoundary } from "../stageDetection/types";
import { boundariesOf } from "./facts";
import { crossDownFrame, crossFaceOf } from "./held";
import { SLOTS, slotContents } from "./pairMistakes";
import { type Slot, type SolveFacts, TURN_ALLOWANCE_MS, type UnitFacts } from "./types";

export type GapCause =
  | { kind: "rotation"; ms: number }
  | { kind: "back"; piece: "corner" | "edge" | "both"; where: "back left" | "back right" }
  | { kind: "stuck"; piece: "corner" | "edge" | "both" }
  | { kind: "last" };

export interface PairFlow {
  unit: string;
  /** 1 … 4. */
  n: number;
  /** The first pair with turns of its own after the cross (its gap is the cross → pair one). */
  first: boolean;
  slot: Slot | null;
  /** The gap before its first turn; what a mistake took is left out. */
  gapMs: number;
  /** When that gap began. */
  fromMs: number;
  startMove: number;
  /** What the solve shows about the gap, strongest first. */
  causes: GapCause[];
  /** The longest stop between its own turns (null: none over the turn allowance). */
  stop: { ms: number; fromMs: number; move: number; secondLook: boolean } | null;
  moves: number;
}

/** A unit's gap before its first turn, without what a mistake took of it. */
export const gapBefore = (u: UnitFacts): number => (u.lookMs > 0 ? u.lookMs + TURN_ALLOWANCE_MS : Math.min(u.gapMs, TURN_ALLOWANCE_MS));

/** The pairs that have turns of their own, in order. */
export const pairUnits = (f: Pick<SolveFacts, "units">): UnitFacts[] => f.units.filter((u) => u.group === "f2l" && u.startMove !== null);

type Rec = Pick<SolveRecord, "moves" | "scramble" | "method" | "cfop" | "roux" | "lbl" | "startRotation" | "rotations">;

/** The physical faces at the back / left / right as the cube was held before raw move `i`; null without recorded rotations. */
export function heldAt(rec: Pick<SolveRecord, "startRotation" | "rotations">, i: number): Frame | null {
  if (rec.startRotation === undefined) return null;
  const alg = [rec.startRotation, ...(rec.rotations ?? []).filter((r) => r.after <= i).map((r) => r.move)].filter(Boolean).join(" ");
  try {
    return toFaceTurns(alg).frame;
  } catch {
    return null;
  }
}

/** Where a slot (cross on D) was as held: only the two at the back have a name here. */
function backName(slot: Slot, crossFrame: Frame, held: Frame): "back left" | "back right" | null {
  const faces = [...slot].map((c) => crossFrame.face[c as Face]);
  if (!faces.includes(held.face.B)) return null;
  return faces.includes(held.face.L) ? "back left" : faces.includes(held.face.R) ? "back right" : null;
}

const pieceWord = (corner: boolean, edge: boolean) => (corner && edge ? "both" : corner ? "corner" : "edge");

export function f2lFlow(rec: Rec, facts: SolveFacts, boundaries: readonly StageBoundary[] = boundariesOf(rec)): PairFlow[] {
  if (rec.method !== "CFOP") return [];
  const units = pairUnits(facts);
  const t: number[] = rec.moves.map((m) => m.relativeMs);
  const crossFace = crossFaceOf(boundaries);
  const frame = crossFace ? crossDownFrame(crossFace) : null;

  // states after i moves, cross on D
  let states: State[] = [];
  const at = (i: number): State | null => {
    if (!frame) return null;
    try {
      if (!states.length) states = [applyMoves(solvedState(), rec.scramble)];
      while (states.length <= i) states.push(applyMove(states[states.length - 1], parseAlg(rec.moves[states.length - 1].move)[0]));
      return view(states[i], frame);
    } catch {
      return null;
    }
  };

  return units.map((u, k): PairFlow => {
    const s = u.startMove!;
    const e = u.endMove!;
    const gapMs = gapBefore(u);
    const causes: GapCause[] = [];
    const before = at(s);
    const after = at(e + 1);
    let slot: Slot | null = null;
    if (before && after && checks.crossSolved(before)) {
      const had = new Set(checks.solvedPairs(before) as Slot[]);
      const now = (checks.solvedPairs(after) as Slot[]).filter((p) => !had.has(p));
      slot = now.includes(u.case?.slot as Slot) ? (u.case!.slot as Slot) : (now[0] ?? null);
    }
    const rotMs = (facts.rotation?.list ?? []).filter((r) => r.unit === u.id && r.before).reduce((a, r) => a + r.ms, 0);
    if (rotMs >= 150) causes.push({ kind: "rotation", ms: rotMs });
    if (slot && before) {
      const c = slotContents(before);
      const corner = SLOTS.find((x) => c[x].corner === slot);
      const edge = SLOTS.find((x) => c[x].edge === slot);
      if (corner || edge) {
        // as the cube was held while looking: before a rotation that ended the gap
        const held = heldAt(rec, s - 1);
        const cornerBack = corner && held ? backName(corner, frame!, held) : null;
        const edgeBack = edge && held ? backName(edge, frame!, held) : null;
        const where = cornerBack ?? edgeBack;
        if (where && (!cornerBack || !edgeBack || cornerBack === edgeBack)) causes.push({ kind: "back", piece: pieceWord(!!cornerBack, !!edgeBack), where });
        else causes.push({ kind: "stuck", piece: pieceWord(!!corner, !!edge) });
      }
    }
    if (k > 0 && k === units.length - 1 && u.id === "f2l-4") causes.push({ kind: "last" });

    let stop: PairFlow["stop"] = null;
    const inMistake = (i: number) => facts.mistakes.some((m) => i > m.fromMove && i <= m.toMove);
    const top = frame?.face.U;
    for (let i = s + 1; i <= e; i++) {
      const ms = t[i] - t[i - 1];
      if (ms <= TURN_ALLOWANCE_MS || inMistake(i) || (stop && ms <= stop.ms)) continue;
      stop = { ms, fromMs: t[i - 1], move: i, secondLook: !!top && rec.moves.slice(s, i).every((m) => m.move[0] === top) };
    }
    return { unit: u.id, n: Number(u.id.slice(-1)), first: k === 0, slot, gapMs, fromMs: t[s] - (s > 0 ? Math.min(gapMs, t[s] - t[s - 1]) : gapMs), startMove: s, causes, stop, moves: u.moves };
  });
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** What the solve shows about a gap, in words, strongest first; null: nothing it can prove. */
export function causeWords(p: PairFlow): string | null {
  const out = p.causes.map((c) => {
    const what = "piece" in c ? (c.piece === "both" ? "both its pieces were" : `its ${c.piece} was`) : "";
    switch (c.kind) {
      case "rotation":
        return `${(c.ms / 1000).toFixed(1)} s of it was turning the whole cube`;
      case "back":
        return `${what} in the ${c.where} slot`;
      case "stuck":
        return `${what} still in a slot`;
      case "last":
        return "it was the only pair left";
    }
  });
  if (!out.length) return p.slot ? "Both its pieces were on top" : null;
  return cap(out.join(", and "));
}
