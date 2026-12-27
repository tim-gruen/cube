/**
 * The trainers' saved choices, and reading the ones saved by earlier versions.
 *
 * Changes to how things were:
 * - `scrambleAsHeld` (a switch, off by default) is now `grip`. Off was written
 *   out with every other change, so a saved "off" says nothing about what
 *   someone wants: everybody starts with "solve", which needs no regrip, and
 *   what is on screen now says how to hold the cube either way.
 * - The Ladder switch (it had a key of its own) and a level become one
 *   `difficulty` per trainer: adapting, mixed, or a fixed length. A level
 *   picked earlier is where the crosses start adapting from (there was only
 *   "one length" to pick); for the others it stays fixed unless the Ladder
 *   was on.
 *
 * Old keys are left where they are.
 */

import type { Face } from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import type { TrainerType } from "../../types/trainer";
import { DEFAULT_BOTTOM, type Family, TRAINERS, type TrainerDef, trainerById } from "../trainerCatalog";
import { type AutoWait, firstWait } from "./firstPair";
import { follows } from "./follow";
import type { GripChoice } from "./grip";
import { isDrill } from "./ideaText";
import { canMix, pickMixedLevel } from "./mixed";
import { DEFAULT_PASS_MARK, type PassMark } from "./passMark";
import { DEFAULT_PLAN_SECONDS, PLAN_SECONDS, type TrainMode, canPlan } from "./planning";
import { AUTO_START, type AutoStep, type Step, stepIndex, stepsFor } from "./progression";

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
  /** Picked by hand: then it goes for free solves as well (services/holdColour). */
  gripChosen: boolean;
  trainMode: TrainMode;
  difficulty: Partial<Record<TrainerType, Difficulty>>;
  autoSteps: Partial<Record<TrainerType, AutoStep>>;
  passMark: PassMark;
  /** Cross + first pair: the wait allowed before the pair; null: it follows you (autoWait). */
  pairWaitMs: number | null;
  autoWait: AutoWait | null;
  /** The same for the second pair, from the end of the first (cross + two pairs). */
  secondWaitMs: number | null;
  autoSecondWait: AutoWait | null;
  /** Seconds to plan, 0: no limit. "Adapts to you" sets its own. */
  planSeconds: number;
  /** Grey stickers on screen from the first turn. */
  hideStickers: boolean;
  /** One step of the climb leads to the next by itself (climb.ts). */
  climbs: boolean;
  /** After a miss the same case comes once more by itself. */
  repeat: boolean;
  /** Short sounds for ready, passed and not passed. */
  sounds: boolean;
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
  gripChosen: false,
  trainMode: "plan",
  difficulty: {},
  autoSteps: {},
  passMark: DEFAULT_PASS_MARK,
  pairWaitMs: null,
  autoWait: null,
  secondWaitMs: null,
  autoSecondWait: null,
  planSeconds: DEFAULT_PLAN_SECONDS,
  hideStickers: false,
  climbs: true,
  repeat: true,
  sounds: true,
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
  s.difficulty = Object.fromEntries(TRAINERS.filter((t) => t.levels && !canPlan(t.id) && s.levels[t.id] !== undefined).map((t) => [t.id, "fixed"]));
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

const clamp = (n: number, r: { min: number; max: number }) => Math.min(r.max, Math.max(r.min, n));

export const trainModeOf = (def: TrainerDef, s: TrainerSettings): TrainMode => (follows(def.id) || isDrill(def.id) ? "plan" : canPlan(def.id) ? s.trainMode : "free");

/** The crosses adapt unless told otherwise; the others keep to one length. */
export function difficultyOf(def: TrainerDef, s: TrainerSettings): Difficulty | null {
  if (!def.levels) return null;
  if (isDrill(def.id)) return "auto";
  const d = s.difficulty[def.id] ?? (canPlan(def.id) ? "auto" : "fixed");
  return d === "mixed" && !canMix(def.id) ? "fixed" : d;
}

export function fixedLevel(def: TrainerDef, s: TrainerSettings): number | null {
  return def.levels && clamp(s.levels[def.id] ?? def.levels.default, def.levels);
}

export interface AutoState {
  steps: Step[];
  index: number;
  at: AutoStep;
}

/** Where "Adapts to you" stands. */
export function autoState(def: TrainerDef, s: TrainerSettings): AutoState | null {
  if (!def.levels) return null;
  const steps = stepsFor(def.id, def.levels, trainModeOf(def, s));
  const saved = s.autoSteps[def.id] ?? { length: s.levels[def.id] ?? AUTO_START[def.id] ?? def.levels.default, limit: 0, since: 0 };
  const index = isDrill(def.id) && !saved.help ? 0 : stepIndex(steps, saved);
  return { steps, index, at: { ...steps[index], since: saved.since } };
}

/** The length practised now; null when it differs from case to case, or there is none. */
export function currentLevel(def: TrainerDef, s: TrainerSettings): number | null {
  const d = difficultyOf(def, s);
  return d === "auto" ? autoState(def, s)!.at.length : d === "fixed" ? fixedLevel(def, s) : null;
}

/** The optimal length for the next case. */
export function drawLevel(def: TrainerDef, s: TrainerSettings, random?: () => number): number | null {
  return def.levels ? (currentLevel(def, s) ?? pickMixedLevel(def.id, random)) : null;
}

/** Cross + first pair: the wait allowed before the pair starts. */
export const pairWait = (s: TrainerSettings): number => s.pairWaitMs ?? s.autoWait?.ms ?? firstWait([]);

/** The wait allowed before the second one starts. */
export const secondWait = (s: TrainerSettings): number => s.secondWaitMs ?? s.autoSecondWait?.ms ?? firstWait([]);

/** Seconds to plan in force (0: no limit). */
export function planLimit(def: TrainerDef, s: TrainerSettings): number {
  if (trainModeOf(def, s) !== "plan") return 0;
  if (follows(def.id)) return 0;
  return difficultyOf(def, s) === "auto" ? autoState(def, s)!.at.limit : s.planSeconds;
}
