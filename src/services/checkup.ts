/**
 * The check-ups done, and the one being done (docs/coach/08-check-up.md).
 *
 *   latestCheckup()   the newest finished one; null: none. The coach may read it.
 *   checkups()        all of them, oldest first
 *
 * Stored under `nact_checkup`, in backups. The running one is saved after
 * every attempt, so closing the page loses at most the attempt in the hands.
 * Small: some 5 kB each.
 */

import { type Face, decodeState, encodeState } from "@wodzik/cubecore/core";
import { mergeCheckups } from "../logic/backupMerge";
import { mostFace } from "../logic/coach/plan";
import { drawF2l, drawLastLayer, SETS } from "../logic/checkup/tasks";
import type { Checkup, Limit, Run, Trial } from "../logic/checkup/types";
import { because } from "../logic/checkup/words";
import { AGAIN_DAYS, HOLDS_DAYS, type Says, checkupOf, daysSince, saysOf } from "../logic/checkup/verdict";
import { MIN_SOLVES, lastLayerMatters, solvesFor } from "../logic/checkup/measure";
import type { CoachRow } from "../logic/coach/types";
import type { Level } from "../logic/insights/levels";
import { frameForBottom } from "../logic/trainerCatalog";

export const CHECKUP_KEY = "nact_checkup";
/** A check-up left alone for longer is about somebody who solved differently. */
const RUN_DAYS = 5;

interface Stored {
  v: 1;
  done: Checkup[];
  run: Run | null;
}
let memory: Stored = { v: 1, done: [], run: null };
/** What was in storage when `memory` was read or written: an import, another tab changes it behind our back. */
let seen: string | null = null;
let version = 0;
const listeners = new Set<() => void>();
export const checkupVersion = () => version;
export function onCheckup(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const isDone = (x: unknown): x is Checkup => {
  const c = x as Partial<Checkup> | null;
  return !!c && typeof c.id === "string" && typeof c.at === "number" && !!c.skills && !!c.facts;
};
const isRun = (x: unknown): x is Run => {
  const r = x as Partial<Run> | null;
  return !!r && typeof r.id === "string" && Array.isArray(r.trials) && Array.isArray(r.ll) && Array.isArray(r.f2l) && [...r.f2l, ...r.ll.map((c) => c.state)].every((s) => !!decodeState(s));
};

function state(): Stored {
  const text = localStorage.getItem(CHECKUP_KEY);
  if (text === seen) return memory;
  seen = text;
  memory = { v: 1, done: [], run: null };
  try {
    const raw = JSON.parse(text ?? "null") as Partial<Stored> | null;
    if (Array.isArray(raw?.done)) memory.done = raw.done.filter(isDone).sort((a, b) => a.at - b.at);
    if (isRun(raw?.run)) memory.run = raw.run;
  } catch {
    // unreadable: start again
  }
  return memory;
}
function commit(patch: Partial<Stored>): void {
  memory = { ...state(), ...patch };
  try {
    const text = JSON.stringify(memory);
    localStorage.setItem(CHECKUP_KEY, text);
    seen = text;
  } catch {
    // full: it lives in memory until the page closes
  }
  version++;
  for (const l of [...listeners]) l();
}

export const checkups = (): readonly Checkup[] => state().done;
export const latestCheckup = (): Checkup | null => state().done.at(-1) ?? null;
/** What the newest one named, while it is new enough to go by. */
export function heldLimit(now = Date.now()): Limit {
  const last = latestCheckup();
  return last && daysSince(last.at, now) <= HOLDS_DAYS ? last.limit : null;
}
/** The same for what it is sure of about F2L and the last layer. */
export function heldSays(now = Date.now()): Says | null {
  const last = latestCheckup();
  return last && daysSince(last.at, now) <= HOLDS_DAYS ? saysOf(last, because(last)) : null;
}
/** The one begun and not finished. */
export function runningCheckup(now = Date.now()): Run | null {
  const { run } = state();
  return run && daysSince(run.trials.at(-1)?.at ?? run.startedAt, now) < RUN_DAYS ? run : null;
}
/** Whether to offer one: none yet, or the last is old enough. */
export function checkupDue(now = Date.now()): boolean {
  const last = latestCheckup();
  return !last || daysSince(last.at, now) >= AGAIN_DAYS;
}

/** A new one, with cases the last one did not have; of the last layer only where it may be the limit. */
export function beginCheckup(rows: readonly CoachRow[], level: Level, now = Date.now()): Run {
  const bottom = mostFace(rows) as Face;
  const frame = frameForBottom(bottom);
  const f2ls = Array.from({ length: SETS }, () => drawF2l(frame));
  const run: Run = {
    id: `checkup-${now}`,
    startedAt: now,
    bottom,
    f2l: f2ls.map((x) => encodeState(x.state)!),
    ways: f2ls.map((x) => x.way),
    ll: lastLayerMatters(solvesFor(rows, latestCheckup()?.at ?? null), level) ? drawLastLayer(frame, new Set(latestCheckup()?.cases)) : [],
    trials: [],
  };
  commit({ run });
  return run;
}
/** After an attempt (or with what is half known taken out again). */
export function saveRun(run: Run): void {
  commit({ run });
}
export const withTrials = (run: Run, ...trials: Trial[]): Run => ({ ...run, trials: [...run.trials, ...trials] });

/** Solves it can be compared with; fewer: none is finished. */
export const enoughSolves = (rows: readonly CoachRow[]): boolean => rows.length >= MIN_SOLVES;
/** All attempts done: what they say, kept with its numbers (the solves go on changing). */
export function finishCheckup(run: Run, rows: readonly CoachRow[], level: Level, now = Date.now()): Checkup {
  const made = checkupOf(run, solvesFor(rows, latestCheckup()?.at ?? null), level, now);
  commit({ done: [...state().done.filter((c) => c.id !== made.id), made], run: null });
  return made;
}

/** A backup's check-ups added to those here (services/dbBackup). Null: nothing new in it. */
export function mergedCheckups(backup: unknown): Stored | null {
  const here = state();
  const theirs = (backup as Partial<Stored> | null)?.done;
  const done = mergeCheckups(here.done, Array.isArray(theirs) ? theirs.filter(isDone) : []);
  return done.length > here.done.length ? { ...here, done } : null;
}
