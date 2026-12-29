/**
 * Opening Drill Algorithms on one case (and one of its algorithms) — from a
 * solve's analysis, the case stats… App listens and switches to the tab.
 */

export interface DrillRequest {
  group: string;
  subgroup?: string;
  caseName: string;
  /** Drill this algorithm of the case (else the case's default one). */
  variantId?: string;
  /**
   * Instead of the whole algorithm: "part", first the few turns it usually goes
   * wrong at (needs `caseName`; without a known turn it is the whole one);
   * "last-turn", the U turn after a PLL; "alike", cases that look alike;
   * "see", any case from two sides; "flow", the last pair into the OLL, or the OLL into the PLL. All but
   * the first are about a whole `group` ("pll", "oll"), `caseName` stays "".
   */
  exercise?: "part" | "last-turn" | "alike" | "see" | "flow" | "turns";
  /** "part": the turn it goes wrong at, when the caller knows it (index in the tokens of the algorithm `variantId`). */
  at?: number;
  /** "alike": these cases, else the ones the user needs most. */
  cases?: string[];
  /** "turns": the fingertrick drill with these turns, else with what is slowest. `group` and `caseName` stay "". */
  sequence?: string[];
  /** Id of the coach's block it is opened for: its line is shown (SessionLine). */
  block?: string;
}

const EVENT = "act-open-drill";

export function openDrill(request: DrillRequest): void {
  window.dispatchEvent(new CustomEvent<DrillRequest>(EVENT, { detail: request }));
}

export function onOpenDrill(fn: (r: DrillRequest) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<DrillRequest>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

/** "Say the last turn": any PLL, and the U turn after it without a stop. Counted by logic/algDrill/tries. */
export const openLastTurn = (block?: string): void => openDrill({ group: "pll", caseName: "", exercise: "last-turn", block });
/** Cases that look alike, mixed; without `cases` the set the user's own solves speak for. */
export const openAlikes = (kind: "oll" | "pll", cases?: string[], block?: string): void => openDrill({ group: kind, caseName: "", exercise: "alike", cases, block });
/** Any case of the set, from a side as it comes. */
export const openSee = (kind: "oll" | "pll", block?: string): void => openDrill({ group: kind, caseName: "", exercise: "see", block });
/** The last pair into the OLL without a stop, or the OLL into the PLL. */
export const openFlow = (block?: string, into: "oll" | "pll" = "oll"): void => openDrill({ group: into, caseName: "", exercise: "flow", block });
/** One algorithm, beginning with the turns it usually goes wrong at. */
export const openAlgPart = (group: string, caseName: string, subgroup?: string): void => openDrill({ group, subgroup, caseName, exercise: "part" });
/** A few turns again and again (components/turning/TurnDrill); without `sequence` the user's slowest. */
export const openTurns = (sequence?: string[], block?: string): void => openDrill({ group: "", caseName: "", exercise: "turns", sequence, block });
