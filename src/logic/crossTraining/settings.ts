/**
 * The trainers' saved choices, and reading the ones saved by earlier versions.
 *
 * Changes to how things were:
 * - `scrambleAsHeld` (a switch, off by default) is now `grip`. Off was written
 *   out with every other change, so a saved "off" says nothing about what
 *   someone wants: everybody starts with "solve", which needs no regrip, and
 *   what is on screen now says how to hold the cube either way.
 * - The Ladder switch (it had a key of its own) and a level become one
 *   `difficulty` per trainer: mixed, adapting, or a fixed length. A level
 *   picked earlier stays; with the Ladder on, it adapts from there.
 *
 * Old keys are left where they are.
 */

import type { Face } from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import type { TrainerType } from "../../types/trainer";
import { DEFAULT_BOTTOM, type Family, TRAINERS, type TrainerDef, trainerById } from "../trainerCatalog";
import type { GripChoice } from "./grip";
import { canMix, pickMixedLevel } from "./mixed";
import { DEFAULT_PASS_MARK, type PassMark } from "./passMark";
import { DEFAULT_PLAN_SECONDS, PLAN_SECONDS, type TrainMode, canPlan } from "./planning";
import { type AutoLevel, autoRange, clampLevel } from "./progression";

export type Difficulty = "mixed" | "auto" | "fixed";

export interface TrainerSettings {
  type: TrainerType;
  lastByFamily: Record<Family, TrainerType>;
  variants: Partial<Record<TrainerType, string>>;
  /** The fixed length. */
  levels: Partial<Record<TrainerType, number>>;
  slots: F2LSlot[];
  bottom: Record<Family, Face>;
  /** Cases on the screen only, not scrambled on the cube. */
  virtual: boolean;
  grip: GripChoice;
  trainMode: TrainMode;
  difficulty: Partial<Record<TrainerType, Difficulty>>;
  autoLevels: Partial<Record<TrainerType, AutoLevel>>;
  passMark: PassMark;
  planSeconds: number;
  /** Grey stickers on screen from the first turn. */
  hideStickers: boolean;
}

export const DEFAULT_SETTINGS: TrainerSettings = {
  type: "cross",
  lastByFamily: { cross: "cross", f2l: "f2l", ll: "oll", roux: "fb", zz: "eoline" },
  variants: {},
  levels: {},
  slots: ["FR"],
  bottom: { ...DEFAULT_BOTTOM },
  virtual: false,
  grip: "solve",
  trainMode: "plan",
  difficulty: {},
  autoLevels: {},
  passMark: DEFAULT_PASS_MARK,
  planSeconds: DEFAULT_PLAN_SECONDS,
  hideStickers: false,
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `raw`: what was saved (anything); `ladder`: the old Ladder switch. */
export function readSettings(raw: unknown, ladder: boolean): TrainerSettings {
  if (!isObject(raw)) return withLadder({ ...DEFAULT_SETTINGS }, ladder);
  const saved = raw as Partial<TrainerSettings>;
  const s: TrainerSettings = {
    ...DEFAULT_SETTINGS,
    ...saved,
    bottom: { ...DEFAULT_BOTTOM, ...saved.bottom },
    lastByFamily: { ...DEFAULT_SETTINGS.lastByFamily, ...saved.lastByFamily },
    passMark: { ...DEFAULT_PASS_MARK, ...saved.passMark },
  };
  delete (s as { scrambleAsHeld?: unknown }).scrambleAsHeld;
  if (!trainerById(s.type)) s.type = "cross";
  if (!Array.isArray(s.slots) || !s.slots.length) s.slots = ["FR"];
  if (s.grip !== "solve" && s.grip !== "standard") s.grip = "solve";
  if (s.trainMode !== "plan" && s.trainMode !== "free") s.trainMode = "plan";
  if (!(PLAN_SECONDS as readonly number[]).includes(s.planSeconds)) s.planSeconds = DEFAULT_PLAN_SECONDS;
  if (isObject(saved.difficulty)) return s;
  // From before difficulties: a level someone had stays theirs.
  s.difficulty = Object.fromEntries(TRAINERS.filter((t) => t.levels && s.levels[t.id] !== undefined).map((t) => [t.id, "fixed"]));
  return withLadder(s, ladder);
}

function withLadder(s: TrainerSettings, ladder: boolean): TrainerSettings {
  if (!ladder) return s;
  return { ...s, difficulty: Object.fromEntries(TRAINERS.filter((t) => t.levels).map((t) => [t.id, "auto"])) };
}

// ─── what is in force for a trainer ───

export function variantOf(def: TrainerDef, s: TrainerSettings): string {
  const v = s.variants[def.id];
  return def.variants && v && def.variants.options.some(([o]) => o === v) ? v : (def.variants?.default ?? "");
}

export function difficultyOf(def: TrainerDef, s: TrainerSettings): Difficulty | null {
  if (!def.levels) return null;
  const d = s.difficulty[def.id] ?? "mixed";
  return d === "mixed" && !canMix(def.id) ? "fixed" : d;
}

export function fixedLevel(def: TrainerDef, s: TrainerSettings): number | null {
  return def.levels && clampLevel(s.levels[def.id] ?? def.levels.default, def.levels);
}

export function autoLevel(def: TrainerDef, s: TrainerSettings): AutoLevel | null {
  if (!def.levels) return null;
  const range = autoRange(def.id, def.levels);
  const at = s.autoLevels[def.id] ?? { level: fixedLevel(def, s)!, since: 0 };
  return { level: clampLevel(at.level, range), since: at.since };
}

/** The level practised now; null when it differs from case to case (mixed) or there is none. */
export function currentLevel(def: TrainerDef, s: TrainerSettings): number | null {
  const d = difficultyOf(def, s);
  return d === "auto" ? autoLevel(def, s)!.level : d === "fixed" ? fixedLevel(def, s) : null;
}

/** The optimal length for the next case. */
export function drawLevel(def: TrainerDef, s: TrainerSettings, random?: () => number): number | null {
  return difficultyOf(def, s) === "mixed" ? pickMixedLevel(def.id, random) : currentLevel(def, s);
}

export const trainModeOf = (def: TrainerDef, s: TrainerSettings): TrainMode => (canPlan(def.id) ? s.trainMode : "free");
