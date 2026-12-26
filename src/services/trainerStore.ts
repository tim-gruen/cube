/**
 * Trainer attempts: a synchronous view of the record database (services/db),
 * same conventions as solveStore. Saving never throws: a failed write is
 * tried again and shown by StorageNotice, and the training goes on.
 * PURE FUNCTIONS — no React hooks.
 */

import type { TrainerAttempt, TrainerType } from "../types/trainer";
import { attemptRecords } from "./db";

/** Every attempt, oldest first. The list is the caller's; the records in it are shared and frozen. */
export function getTrainerAttempts(): TrainerAttempt[] {
  return attemptRecords.all();
}

/** Attempts for one difficulty class — (type, targetLength) is what defines comparable stats. */
export function getTrainerAttemptsFor(type: TrainerType, targetLength: number): TrainerAttempt[] {
  return attemptRecords.filter((a) => a.type === type && a.targetLength === targetLength);
}

export function saveTrainerAttempt(attempt: TrainerAttempt): void {
  attemptRecords.add(attempt);
}

export function deleteTrainerAttempt(id: string): void {
  attemptRecords.delete([id]);
}
