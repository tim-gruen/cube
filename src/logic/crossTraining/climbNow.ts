/**
 * Which step of the climb (climb.ts) someone is at, for the coach's plan: one
 * corner, a corner and its edge, or the whole first pair. It is the trainer's
 * own place, with the trainer's own rule applied to what was tried since.
 *
 * A block of the plan has a fixed length, so the trainer does not count its
 * tries towards the next step. Here they do count: whoever only practises with
 * the plan climbs as well. Nothing is saved: the same tries give the same step,
 * and the trainer's place stays the user's.
 *
 * Two pairs are a weakness of their own to the coach, so the climb ends at the
 * first pair here; how long its crosses are and how long it may wait is the
 * plan's (coach/plan).
 *
 * Pure.
 */

import type { TrainerAttempt } from "../../types/trainer";
import { trainerById } from "../trainerCatalog";
import { CLIMB, climbTo } from "./climb";
import { countsAsPass } from "./passMark";
import { WINDOW, stepChange } from "./progression";
import { type TrainerSettings, autoState } from "./settings";

export type ClimbType = "cross-corner" | "cross-edge" | "cross-pair";
export interface ClimbStep {
  type: ClimbType;
  /** Moves of the cross; null: as they come. */
  length: number | null;
}

/** Ours. */
const RECENT_MS = 14 * 86_400_000;

const STEPS = CLIMB.filter((t): t is ClimbType => t !== "cross-pairs");
const isStep = (t: string): t is ClimbType => (STEPS as readonly string[]).includes(t);

/** The step the trainer was left at; the first pair for somebody who never began. */
function placeOf(s: TrainerSettings): ClimbType {
  const last = s.lastByFamily.cross;
  if (isStep(last)) return last;
  if (last === "cross-pairs") return "cross-pair";
  const been = STEPS.filter((t) => s.autoSteps[t]?.since).sort((a, b) => s.autoSteps[b]!.since - s.autoSteps[a]!.since);
  return been[0] ?? "cross-pair";
}

const stateOf = (type: ClimbType, s: TrainerSettings) => autoState(trainerById(type)!, { ...s, trainMode: "plan" })!;

export function climbNow(s: TrainerSettings, attempts: readonly TrainerAttempt[], now = Date.now()): ClimbStep {
  let type = placeOf(s);
  let { steps, index, at } = stateOf(type, s);
  const here = (): ClimbStep => ({ type, length: steps[index].length });
  if (!s.climbs) return here();
  let since = at.since;
  let results: boolean[] = [];
  const kept: Partial<Record<ClimbType, number>> = {};
  for (const a of [...attempts].sort((x, y) => x.endedAt - y.endedAt)) {
    if (a.type !== type || a.endedAt <= since || a.retry || a.trainMode !== "plan") continue;
    const pair = type === "cross-pair";
    // misses from long ago, when there was nothing easier to go to, are no reason to go there today
    if (pair && a.endedAt < now - RECENT_MS) continue;
    // the plan makes the pair harder in its own way; only failing at its shortest crosses is for the climb
    const length = pair ? steps[0].length : steps[index].length;
    if (length !== null && a.targetLength !== length) continue;
    results = [...results, countsAsPass(a, s.passMark)].slice(-WINDOW);
    const change = stepChange(results);
    if (!change) continue;
    if (pair && change > 0) {
      results = [];
      continue;
    }
    const to = climbTo(type, steps, pair ? 0 : index, change);
    if (to && isStep(to)) {
      kept[type] = index;
      type = to;
      ({ steps, index, at } = stateOf(type, s));
      index = kept[type] ?? index;
    } else index = Math.min(steps.length - 1, Math.max(0, index + change));
    since = a.endedAt;
    results = [];
  }
  return here();
}
