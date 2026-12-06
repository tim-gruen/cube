/**
 * Step focus for the solve replay (user complaint after 08: "I don't know
 * which F2L piece I should be looking at and the rotation is arbitrary").
 * For each CFOP step, what to show in the replay:
 *
 * - a cubecore mask (per home sticker, so it follows the pieces as they move):
 *   the cross: its four edges; a pair: its corner and edge in colour, the
 *   cross and the pairs solved before it dimmed, the rest grey; OLL / PLL:
 *   cubecore's own CFOP_MASKS.oll / .pll (OLL: only the top-facing colour);
 * - a view turn about the vertical axis that brings the pair's slot to the
 *   front-right (the corner the replay's camera looks at), yellow kept on top;
 * - a caption naming the step and its pieces in plain colours.
 *
 * Slots and letters are HELD (cross on D: frameForBottom(crossFace)); masks
 * are built for that frame with buildMask, so they mark the physical pieces.
 *
 * Pure.
 */

import { type Face, type Frame, type Mask, type MaskRule, buildMask } from "@wodzik/cubecore/core";
import { CFOP_MASKS } from "@wodzik/cubecore/cfop";
import type { SolveRecord } from "../types/solve";
import type { StageBoundary } from "./stageDetection/types";
import { type StageCase, SLOT_SUBGROUP, caseTitle } from "./solveCases";
import { BOTTOM_COLOURS } from "./trainerCatalog";
import { crossDownFrame, crossFaceOf } from "./insights/held";
import type { PairEfficiency } from "./insights/pairEfficiency";
import type { Slot, UnitFacts } from "./insights/types";

export type FocusKind = "cross" | "pair" | "oll" | "pll";

export interface StepFocus {
  /** Stage / unit id: "cross", "f2l-1"…, "oll", "pll", "auf". */
  unit: string;
  kind: FocusKind;
  /** Stage group label, as the timeline and the replay bar name it ("Cross", "F2L", "OLL", "PLL", "AUF"). */
  group: string;
  /** A pair: its held slot (null when no slot was solved in it). */
  slot: Slot | null;
  /** A pair: held slots solved before it. */
  solvedBefore: Slot[];
  mask: Mask;
  /** View turn about the vertical axis, degrees (counter-clockwise from above: + is a y'). */
  turnDeg: number;
  caption: string;
}

// ─── pieces ───

/** Held slot → its column (x, z), cross on D. */
const SLOT_XZ: Record<Slot, readonly [number, number]> = { FR: [1, 1], FL: [-1, 1], BL: [-1, -1], BR: [1, -1] };
const inSlot = (pos: readonly number[], slot: Slot) => pos[0] === SLOT_XZ[slot][0] && pos[2] === SLOT_XZ[slot][1] && pos[1] <= 0;

/** Which stickers matter for a step, canonical (cross on D). */
export function focusRule(kind: FocusKind, slot: Slot | null = null, solvedBefore: readonly Slot[] = []): MaskRule {
  if (kind === "cross") return CFOP_MASKS.cross;
  if (kind === "oll") return CFOP_MASKS.oll;
  if (kind === "pll") return CFOP_MASKS.pll;
  return (_f, c) => {
    if (c.kind === "center") return "regular";
    if (slot && inSlot(c.pos, slot)) return "regular";
    if (c.kind === "edge" && c.pos[1] === -1) return "dim"; // the cross
    if (solvedBefore.some((s) => inSlot(c.pos, s))) return "dim";
    return "ignored";
  };
}

export const focusMask = (kind: FocusKind, frame: Frame, slot: Slot | null = null, solvedBefore: readonly Slot[] = []): Mask =>
  buildMask(focusRule(kind, slot, solvedBefore), frame);

// ─── view ───

/**
 * The view turn that brings a held slot to the front-right (the replay's
 * camera looks at the F / R corner): FR none, FL a y' (+90°), BL y2, BR a y (−90°).
 */
export const SLOT_TURN_DEG: Record<Slot, number> = { FR: 0, FL: 90, BL: 180, BR: -90 };

export type Quat = { x: number; y: number; z: number; w: number };
/** a · b (b first, then a). */
export function qMul(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}
export function qAxis(ax: number, ay: number, az: number, deg: number): Quat {
  const h = (deg * Math.PI) / 360;
  const s = Math.sin(h);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(h) };
}
/** The hold turned about the screen's vertical axis (after the hold: yellow stays on top). */
export const turnedView = (hold: Quat, deg: number): Quat => (deg ? qMul(qAxis(0, 1, 0, deg), hold) : hold);

// ─── words ───

const COLOUR_OF: Record<Face, string> = Object.fromEntries(BOTTOM_COLOURS.map(([f, name]) => [f, name.toLowerCase()])) as Record<Face, string>;
/** A physical face's colour name (home scheme: U white, F green…). */
export const colourOf = (face: Face): string => COLOUR_OF[face];

/** A held slot's two colours, front / back face first: white cross, slot FL → ["green", "red"]. */
export function slotColours(slot: Slot, frame: Frame): [string, string] {
  return [colourOf(frame.face[slot[0] as Face]), colourOf(frame.face[slot[1] as Face])];
}

const GROUP: Record<FocusKind, string> = { cross: "Cross", pair: "F2L", oll: "OLL", pll: "PLL" };

function pairCaption(n: string, slot: Slot | null, frame: Frame, c: StageCase | undefined, eff: PairEfficiency | undefined, unit: UnitFacts | undefined): string {
  const parts = [`Pair ${n}`];
  if (slot) parts.push(`${slotColours(slot, frame).join("–")} pair → ${SLOT_SUBGROUP[slot]} slot`);
  if (c?.name === "skip") parts.push("skip");
  else if (c?.kind === "af2l") parts.push(`${c.name} (a piece stuck in ${c.subgroup ? `the ${c.subgroup}` : "another"} slot)`);
  else if (c && c.name !== "other") parts.push(eff?.stdAlg ? `${caseTitle(c)} (std ${eff.stdAlg})` : caseTitle(c));
  else if (c?.name === "other") parts.push("not a standard case");
  const moves = eff?.movesUsed ?? unit?.moves;
  if (moves !== undefined && c?.name !== "skip") parts.push(eff ? `${moves} moves, optimal ${eff.optimal}` : `${moves} moves`);
  return parts.join(" · ");
}

/** A last-layer step's caption: its case name ("OLL 27", "PLL T", "OLL skip"), else the step. */
const llCaption = (group: string, c: StageCase | undefined) => (c && c.name !== "other" ? caseTitle(c) : group);

// ─── per solve ───

/**
 * Every CFOP step's focus, by stage id. Empty for other methods or without
 * a cross face (old records). `cases`: solveCases of these boundaries;
 * `pairs`: useSolverFacts' pairEfficiency (null while loading).
 */
export function stepFocuses(
  record: Pick<SolveRecord, "method">,
  boundaries: readonly StageBoundary[],
  cases: Record<string, StageCase>,
  pairs: readonly PairEfficiency[] | null,
  units: readonly UnitFacts[] = []
): Record<string, StepFocus> {
  if (record.method !== "CFOP") return {};
  const crossFace = crossFaceOf(boundaries);
  if (!crossFace) return {};
  const frame = crossDownFrame(crossFace);
  const out: Record<string, StepFocus> = {};
  const add = (unit: string, kind: FocusKind, caption: string, slot: Slot | null = null, solvedBefore: Slot[] = [], group = GROUP[kind]) => {
    out[unit] = { unit, kind, group, slot, solvedBefore, mask: focusMask(kind, frame, slot, solvedBefore), turnDeg: slot ? SLOT_TURN_DEG[slot] : 0, caption };
  };
  add("cross", "cross", `Cross · ${colourOf(crossFace)} edges`);
  const solved: Slot[] = [];
  for (const n of ["1", "2", "3", "4"]) {
    const unit = `f2l-${n}`;
    const c = cases[unit];
    const eff = pairs?.find((p) => p.unit === unit);
    const slot = ((c?.slot ?? eff?.slot) as Slot | undefined) ?? null;
    add(unit, "pair", pairCaption(n, slot, frame, c, eff, units.find((u) => u.id === unit)), slot, [...solved]);
    if (slot) solved.push(slot);
  }
  add("oll", "oll", llCaption("OLL", cases.oll));
  add("pll", "pll", llCaption("PLL", cases.pll));
  add("auf", "pll", "AUF", null, [], "AUF");
  return out;
}
