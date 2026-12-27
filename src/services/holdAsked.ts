/**
 * The hold the hands were asked for last, whichever page asked: so that the
 * next one can tell whether anything changes for them (HoldLabel, and the
 * moment between two exercises). Kept for this visit only, and forgotten after
 * a break: nobody holds a cube that long.
 */

import type { Frame } from "@wodzik/cubecore/core";

const KEEP_MS = 30 * 60_000;
let last: { frame: Frame; at: number } | null = null;

export const askedHold = (now = Date.now()): Frame | null => (last && now - last.at < KEEP_MS ? last.frame : null);
/** Said, or shown: this is how it is held from now on. */
export const holdAsked = (frame: Frame | null, now = Date.now()): void => void (last = frame && { frame, at: now });
