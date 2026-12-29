/**
 * Solves for the cross on the Solve page (logic/crossTraining/crossSolves): is
 * it on, how long are the crosses, and the scrambles for it.
 *
 * On and the length are kept, so a reload goes on with them. The next scramble
 * is made ahead and kept as well, like the normal ones (scrambleQueue), with
 * what it was made for: another length or colour, and it is not used. Every
 * scramble is checked before it is shown: it leads to the case, and the
 * shortest cross has the length that is said.
 */

import { type Face, type State, applyMoves, formatAlg, solvedState, statesEqual } from "@wodzik/cubecore/core";
import { type LengthChoice, crossOptimum, drawLength, isLengthChoice, stateWithCross } from "../logic/crossTraining/crossSolves";
import { tableInSteps } from "../logic/crossTraining/shortScramble";
import { frameForBottom } from "../logic/trainerCatalog";
import { cubecoreSolver } from "./cubecoreSolver";
import { loadSolveSession, saveSolveSession } from "./lastView";
import type { ReadyScramble } from "./scrambleQueue";
import { CUSTOM_SCRAMBLES_SESSION_NAME, getSessions, saveSession } from "./solveStore";
import { openTab } from "./tabNav";
import type { StoredSession } from "../types/solve";

const KEY = "nact_cross_solves";
const NEXT_KEY = "nact_next_cross_scramble";
/** The first length that is hard to see for most: half of all scrambles have it. */
const USUAL: LengthChoice = "6";

export interface CrossSolves {
  on: boolean;
  length: LengthChoice;
}

let now: CrossSolves | null = null;
const listeners = new Set<() => void>();

export function crossSolves(): CrossSolves {
  if (now) return now;
  let kept: Partial<CrossSolves> | null = null;
  try {
    kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<CrossSolves> | null;
  } catch {
    // unreadable: off
  }
  return (now = { on: kept?.on === true, length: isLengthChoice(kept?.length) ? kept.length : USUAL });
}
export function setCrossSolves(patch: Partial<CrossSolves>): void {
  now = { ...crossSolves(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(now));
  } catch {
    // full: it holds for this visit only
  }
  listeners.forEach((fn) => fn());
}
export function onCrossSolves(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Only whole CFOP solves on the clock have a cross to look at. */
export const canCrossSolve = (s: Pick<StoredSession, "solveMethod" | "startingStage" | "moveCountOnly">): boolean => s.solveMethod === "CFOP" && s.startingStage === "scratch" && !s.moveCountOnly;

/** From another page: on, with this length, in a session where it can be. */
export function openCrossSolves(length: LengthChoice): void {
  setCrossSolves({ on: true, length });
  const sessions = getSessions();
  const fits = sessions.filter((s) => s.name !== CUSTOM_SCRAMBLES_SESSION_NAME && canCrossSolve(s));
  if (!fits.length) {
    const own: StoredSession = { id: crypto.randomUUID(), name: "Cross", inspectionMode: "unlimited", customInspectionSeconds: 15, inputMethod: "cube", startingStage: "scratch", solveMethod: "CFOP", moveCountOnly: false };
    saveSession(own);
    saveSolveSession(own.id);
  } else if (!sessions.length || !fits.some((s) => s.id === loadSolveSession(sessions, false))) saveSolveSession(fits[0].id);
  openTab("solve");
}

// ─── its scrambles ───

/** The table of all crosses, made in slices: the page may be drawing. */
async function table(): Promise<void> {
  const steps = tableInSteps();
  for (let until = performance.now() + 8; !steps.next().done; )
    if (performance.now() > until) {
      await new Promise((r) => setTimeout(r, 0));
      until = performance.now() + 8;
    }
}

async function make(choice: LengthChoice, face: Face): Promise<ReadyScramble> {
  await table();
  const frame = frameForBottom(face);
  const length = drawLength(choice);
  const wanted = stateWithCross(length, frame);
  const solver = cubecoreSolver();
  const moves = (await solver.solveBetween(solvedState(), wanted)) ?? (await solver.solveBetween(solvedState(), wanted, { maxLength: 25 }));
  const state: State | null = moves && applyMoves(solvedState(), moves);
  if (!state || !statesEqual(state, wanted) || crossOptimum(state, frame) !== length) throw new Error("No scramble found.");
  return { moves: formatAlg(moves!), state };
}

let ahead: { of: string; done: Promise<void> } | null = null;

function stored(of: string): ReadyScramble | null {
  try {
    const next = JSON.parse(localStorage.getItem(NEXT_KEY) ?? "null") as { of?: unknown; moves?: unknown } | null;
    if (next?.of !== of || typeof next.moves !== "string") return null;
    localStorage.removeItem(NEXT_KEY);
    return { moves: next.moves, state: applyMoves(solvedState(), next.moves) };
  } catch {
    return null;
  }
}

function prepare(choice: LengthChoice, face: Face): void {
  const of = `${choice}|${face}`;
  if (ahead?.of === of) return;
  const mine = {
    of,
    done: make(choice, face)
      .then((s) => {
        // another length was chosen meanwhile
        if (ahead === mine) localStorage.setItem(NEXT_KEY, JSON.stringify({ of, moves: s.moves }));
      })
      .catch(() => undefined) // made when it is asked for
      .finally(() => {
        if (ahead === mine) ahead = null;
      }),
  };
  ahead = mine;
}

/** The next scramble with such a cross on `face`, from solved: the kept one at once, else a new one. The one after it is made behind it. */
export async function takeCrossScramble(choice: LengthChoice, face: Face): Promise<ReadyScramble> {
  const of = `${choice}|${face}`;
  let ready = stored(of);
  if (!ready && ahead?.of === of) {
    await ahead.done;
    ready = stored(of);
  }
  const s = ready ?? (await make(choice, face));
  prepare(choice, face);
  return s;
}

/** For the tests: what a reload does. */
export function resetCrossSolves(): void {
  now = null;
  ahead = null;
}
