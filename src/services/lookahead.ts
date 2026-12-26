/**
 * What the lookahead drill keeps between visits (`nact_lookahead`: the pace it
 * has got to, sound, light, cross colour; in backups), what it takes from the
 * solver's own solves, and how the coach opens it.
 */

import type { Face } from "@wodzik/cubecore/core";
import type { CoachRow } from "../logic/coach/types";
import { mostFace } from "../logic/coach/plan";
import { mainRows } from "../logic/coach/rows";
import { type Usual, clampPace, usualOf } from "../logic/lookahead/pace";
import { coachSolves, rowOfSolve } from "./coachData";
import { openTab } from "./tabNav";

const KEY = "nact_lookahead";
/** Solves the drill looks at: enough for a pace, read within a blink. */
const SOLVES = 25;

export interface LookaheadSettings {
  /** null: not begun, taken from the solves. */
  pace: number | null;
  streak: number;
  sound: boolean;
  volume: number;
  light: boolean;
  /** The face that goes down; null: the one most crosses were on. */
  bottom: Face | null;
}
const DEFAULTS: LookaheadSettings = { pace: null, streak: 0, sound: true, volume: 0.5, light: true, bottom: null };

export function lookaheadSettings(): LookaheadSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<LookaheadSettings> | null;
    if (!raw || typeof raw !== "object") return DEFAULTS;
    return {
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

let asked = false;
/** Opened by "Start" in the coach's plan: that click has already started it. */
export function openLookahead(): void {
  asked = true;
  openTab("lookahead");
}
/** Whether it was opened that way, once. */
export function wasAsked(): boolean {
  const a = asked;
  asked = false;
  return a;
}
