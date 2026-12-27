/**
 * The hold the hands were asked for last, whichever page asked: so that the
 * next one can tell whether anything changes for them (HoldLabel, and the
 * moment between two exercises). Kept for this visit only, and forgotten after
 * a break: nobody holds a cube that long. `followed`: the cube was turned there,
 * so it really is in that hold. Pages that were only looked at say nothing.
 */

import type { Frame } from "@wodzik/cubecore/core";

const KEEP_MS = 30 * 60_000;
let last: { frame: Frame; at: number; followed: boolean } | null = null;

export const askedHold = (followed = false, now = Date.now()): Frame | null => (last && now - last.at < KEEP_MS && (last.followed || !followed) ? last.frame : null);
/** Said, or shown: this is how it is held from now on. */
export const holdAsked = (frame: Frame | null, now = Date.now()): void => void (last = frame && { frame, at: now, followed: last?.frame.id === frame.id && last.followed });
export const holdFollowed = (now = Date.now()): void => void (last &&= { ...last, at: now, followed: true });
