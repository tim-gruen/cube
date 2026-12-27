/** The step before the first pair someone is at (crossTraining/climbNow), from what the trainer saved. Never writes. */

import { type ClimbStep, climbNow } from "../logic/crossTraining/climbNow";
import { readSettings } from "../logic/crossTraining/settings";
import { getTrainerAttempts } from "./trainerStore";

export function climbStep(): ClimbStep {
  let raw: unknown = null;
  let ladder = false;
  try {
    // the keys are TrainersPage's
    raw = JSON.parse(localStorage.getItem("nact_trainers") ?? "null");
    ladder = localStorage.getItem("nact_trainer_ladder") === "true";
  } catch {
    // unreadable: as if nothing was saved
  }
  return climbNow(readSettings(raw, ladder), getTrainerAttempts());
}
