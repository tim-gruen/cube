/**
 * The tables of the step practised last, read (or built) in the solver's
 * worker before anybody opens it: its first case is there at once then. Whoever
 * never chose a step that needs any has nothing prepared.
 */

import { SLOTS, trainerById } from "../logic/trainerCatalog";
import { readSettings, variantOf } from "../logic/crossTraining/settings";
import { cubecoreSolver } from "./cubecoreSolver";

/** Call once at the start. Never fails. */
export async function prepareStep(): Promise<void> {
  try {
    const text = localStorage.getItem("nact_trainers");
    if (!text) return;
    const s = readSettings(JSON.parse(text), false);
    const def = trainerById(s.type);
    const stage = def?.levels && def.stage(variantOf(def, s), SLOTS);
    if (stage) await cubecoreSolver().warmUp([stage]);
  } catch {
    // only a head start: the page itself says what is wrong
  }
}
