/**
 * What the lookahead drill keeps between visits (`nact_lookahead`: the step and
 * the pace it has got to, sound, light, cross colour; in backups), what it takes from the
 * solver's own solves, and how the coach opens it.
 */

import { type Face, type Frame, type Move, type State, unreframe } from "@wodzik/cubecore/core";
import type { CoachRow } from "../logic/coach/types";
import { mostFace } from "../logic/coach/plan";
import { mainRows } from "../logic/coach/rows";
import { type Focus, f2lFor } from "../logic/f2lPatterns/focus";
import { STEPS, type Step, nextStep, stepOf } from "../logic/lookahead/steps";
import { neverShows } from "../logic/lookahead/shown";
import { type Usual, clampPace, usualOf } from "../logic/lookahead/pace";
import { coachSolves, rowOfSolve } from "./coachData";
import { cubecoreSolver } from "./cubecoreSolver";
import { openTab } from "./tabNav";
import { getTrainerAttempts } from "./trainerStore";

const KEY = "nact_lookahead";
/** Solves the drill looks at: enough for a pace, read within a blink. */
const SOLVES = 25;

export interface LookaheadSettings {
  /** logic/lookahead/steps. */
  step: Step;
  /** Tries count for moving on from then on. */
  stepSince: number;
  /** "Find first": the next pair is shown with the cube (logic/lookahead/shown). */
  show: boolean;
  /** Turned on by hand then: tries before it do not turn it off again (`stopsAsking`). */
  showSince: number;
  /** null: not begun, taken from the solves. */
  pace: number | null;
  streak: number;
  sound: boolean;
  volume: number;
  light: boolean;
  /** The face that goes down; null: the one most crosses were on. */
  bottom: Face | null;
}
const DEFAULTS: LookaheadSettings = { step: "find", stepSince: 0, show: true, showSince: 0, pace: null, streak: 0, sound: true, volume: 0.5, light: true, bottom: null };

export function lookaheadSettings(): LookaheadSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<LookaheadSettings> | null;
    // Kept from before there were steps: whoever has turned to the beat stays there. (These settings are written on a
    // mere visit, so that they are there proves nothing; brought in from a backup, the tries may be there without them.)
    const step = STEPS.find((s) => s === raw?.step) ?? (typeof raw?.pace === "number" || getTrainerAttempts().some((a) => a.type === "lookahead") ? "beat" : "find");
    if (!raw || typeof raw !== "object") return { ...DEFAULTS, step };
    return {
      step,
      stepSince: typeof raw.stepSince === "number" && Number.isFinite(raw.stepSince) ? raw.stepSince : 0,
      show: raw.show !== false,
      showSince: typeof raw.showSince === "number" && Number.isFinite(raw.showSince) ? raw.showSince : 0,
      pace: typeof raw.pace === "number" && Number.isFinite(raw.pace) ? clampPace(raw.pace) : null,
      streak: raw.streak === 1 ? 1 : 0,
      sound: raw.sound !== false,
      volume: typeof raw.volume === "number" ? Math.min(1, Math.max(0, raw.volume)) : DEFAULTS.volume,
      light: raw.light !== false,
      bottom: typeof raw.bottom === "string" && "URFDLB".includes(raw.bottom) && raw.bottom.length === 1 ? raw.bottom : null,
    };
  } catch {
    return DEFAULTS;
  }
}
export function saveLookaheadSettings(s: LookaheadSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // not kept
  }
}

export interface FromSolves extends Usual {
  bottom: Face;
}
/** The newest solves, one at a time so that the page stays quick. */
export async function readUsual(): Promise<FromSolves> {
  const rows: CoachRow[] = [];
  for (const s of coachSolves().slice(0, SOLVES)) {
    await new Promise((r) => setTimeout(r, 0));
    const row = rowOfSolve(s);
    if (row) rows.push(row);
  }
  const main = mainRows(rows);
  return { ...usualOf(main), bottom: mostFace(main) as Face };
}

/** After a set: the step from here on, by the tries of the one it is at (logic/lookahead/steps). */
export function stepAfterSet({ step, stepSince }: Pick<LookaheadSettings, "step" | "stepSince">) {
  return nextStep(step, getTrainerAttempts().flatMap((a) => (a.type === "lookahead" && !a.isDNF && stepOf(a) === step && a.endedAt >= stepSince ? [{ at: a.endedAt, passed: !!a.passed, had: a.hadNext }] : [])));
}

/** Asked for two sets long and never done: the next pair is not asked for any more, until it is turned on again. */
export function stopsAsking({ showSince }: Pick<LookaheadSettings, "showSince">): boolean {
  return neverShows(getTrainerAttempts().filter((a) => a.type === "lookahead" && a.endedAt >= showSince).sort((a, b) => b.endedAt - a.endedAt));
}

export interface LookaheadRequest {
  /** The coach's block: what its F2Ls are picked for and how many there are. */
  block?: string;
  /** At this beat; else where the drill left it. */
  pace?: number | null;
  /** Not the drill: what the user's F2Ls show. */
  patterns?: true;
}
let asked: LookaheadRequest | null = null;
let times = 0;
const listeners = new Set<() => void>();
/** Counts the openings: from the drill's own page (its patterns) no tab changes, and it has to begin again all the same. */
export const timesAsked = () => times;
export function onLookaheadAsked(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
/** Opened by "Start" in the coach's plan, or by a pattern: that click has already started it. */
export function openLookahead(request: LookaheadRequest = {}): void {
  asked = request;
  times++;
  openTab("lookahead");
  for (const l of [...listeners]) l();
}
/** What it was opened for that way; null: by its tab. Until the page has begun it (`askedDone`): a render may be thrown away. */
export const whatWasAsked = (): LookaheadRequest | null => asked;
export function askedDone(): void {
  asked = null;
}

/** Longest stretch of looking for an F2L between two frames. */
const SLICE_MS = 8;
/** The turns from the cube as it is to an F2L that holds what `focus` asks for. */
export async function focusScramble(focus: Focus, frame: Frame, from: State): Promise<{ state: State; moves: Move[] } | null> {
  const search = f2lFor(focus);
  let r = search.next();
  while (!r.done) {
    const until = performance.now() + SLICE_MS;
    while (!r.done && performance.now() < until) r = search.next();
    if (!r.done) await new Promise((ok) => setTimeout(ok, 0));
  }
  const state = unreframe(r.value, frame);
  const moves = await cubecoreSolver().solveBetween(from, state);
  return moves && { state, moves };
}
