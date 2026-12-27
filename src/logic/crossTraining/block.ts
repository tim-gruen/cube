/**
 * Practising a block of the coach's plan: its case length and its pass mark
 * are in force while it runs, on top of the user's own choices, which stay as
 * they are. Without this the attempts would drift to another length ("Adapts
 * to you") and be judged by another mark than the one the block counts by.
 */

import type { F2LSlot } from "@wodzik/cubecore/cfop";
import type { TrainerRequest } from "../../services/trainerNav";
import { leftAt } from "../../services/trainerEntry";
import { trainerById } from "../trainerCatalog";
import type { TrainerSettings } from "./settings";

/** What a request sets, whether it is kept (a case from a solve) or only laid over (a block). */
export function requested(r: TrainerRequest, s: TrainerSettings): Partial<TrainerSettings> {
  const d = trainerById(r.type);
  if (!d) return {};
  return {
    type: d.id,
    lastByFamily: leftAt(s.lastByFamily, d),
    ...(r.variant !== undefined ? { variants: { ...s.variants, [d.id]: r.variant } } : {}),
    ...(r.slots ? { slots: r.slots as F2LSlot[] } : {}),
    bottom: { ...s.bottom, [d.family]: r.bottom },
    virtual: r.virtual,
  };
}

/** The settings while the block of request `r` is practised. */
export function forBlock(r: TrainerRequest, s: TrainerSettings): TrainerSettings {
  const cross = r.block?.cross;
  const level = r.level ?? null;
  return {
    ...s,
    ...requested(r, s),
    ...(level !== null ? { difficulty: { ...s.difficulty, [r.type]: "fixed" as const }, levels: { ...s.levels, [r.type]: level } } : {}),
    ...(cross && level !== null
      ? {
          trainMode: "plan" as const,
          planSeconds: 0,
          // a block that says nothing about the number of moves does not judge it
          passMark: { maxOver: Math.max(0, (cross.maxMoves ?? Infinity) - level), maxPauseMs: cross.maxPauseMs },
          ...(cross.maxWaitMs !== undefined ? { pairWaitMs: cross.maxWaitMs } : {}),
          ...(cross.maxSecondWaitMs !== undefined ? { secondWaitMs: cross.maxSecondWaitMs } : {}),
        }
      : {}),
  };
}
