/**
 * The end of a lookahead try. Everything it changes is kept first, and only
 * then does the coach hear of it: with the last try of a round his session
 * opens the next page within that very call, and at the end of a session it
 * makes tomorrow's plan there, from the step the drill is at. Told first, the
 * step up was lost with the page, and the end named the old one.
 */

import { isDone } from "../logic/coach/progress";
import type { StoredBlock } from "../logic/coach/types";
import { nextPace } from "../logic/lookahead/pace";
import { type Move, stepOf } from "../logic/lookahead/steps";
import type { TrainerAttempt } from "../types/trainer";
import { coachProgressChanged } from "./coachPlan";
import { type LookaheadSettings, saveLookaheadSettings, stepAfterSet, stopsAsking } from "./lookahead";
import { saveTrainerAttempt } from "./trainerStore";

interface Around {
  /** The coach's block it counts for, as it was before this try. */
  block: Pick<StoredBlock, "done" | "target"> | null;
  /** Without a block: a set is full with it. */
  full: boolean;
  /** The next pair was asked to be shown. */
  showing: boolean;
}
/** Keeps the try and what follows from it. `move`: the set is over, and where it leads. */
export function keepTry(attempt: TrainerAttempt, was: LookaheadSettings, { block, full, showing }: Around): { settings: LookaheadSettings; move: Move | null } {
  saveTrainerAttempt(attempt);
  const step = stepOf(attempt);
  let settings = was;
  if (showing && stopsAsking(was)) settings = { ...settings, show: false };
  if (step === "beat" && attempt.pace !== undefined) settings = { ...settings, ...nextPace({ pace: attempt.pace, streak: was.streak }, !!attempt.passed) };
  // the end of a set is where the drill moves; a block of another step says nothing about this one
  const ended = (block ? isDone({ ...block, done: block.done + 1 }) : full) && step === was.step;
  const move = ended ? stepAfterSet(was) : null;
  if (move?.why) settings = { ...settings, step: move.step, stepSince: attempt.endedAt + 1 };
  if (settings !== was) saveLookaheadSettings(settings);
  coachProgressChanged();
  return { settings, move };
}
