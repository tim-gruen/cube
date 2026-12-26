/**
 * How the cube is held, as one answer for everything on screen.
 *
 * The trainer used to letter scrambles for white top / green front while it
 * drew the cube the way it is solved (yellow top for a white cross). Letters
 * and picture disagreed, nothing said so, and the switch that lined them up
 * ("Scramble as held") did not say what it changed.
 *
 * Now there is always exactly one hold: the scramble's letters, the drawn cube
 * and the words "Yellow on top, green in front" all come from the same Frame.
 *
 * - "solve" (default): the scramble is lettered for the hold you solve in, so
 *   the cube never has to be turned over.
 * - "standard": scrambled white top, green front, as at a competition. Then
 *   the cube has to be turned before solving, and the page shows that moment.
 */

import { type Face, type Frame, IDENTITY_FRAME } from "@wodzik/cubecore/core";
import { rotationBetween } from "@wodzik/cubecore/bluetooth";
import { BOTTOM_COLOURS } from "../trainerCatalog";

export type GripChoice = "solve" | "standard";

export interface HeldColour {
  face: Face;
  name: string;
  colour: string;
}

const colourOf = (face: Face): HeldColour => {
  const [, name, colour] = BOTTOM_COLOURS.find(([f]) => f === face)!;
  return { face, name, colour };
};

/** The two colours that say how to hold the cube. */
export const holdOf = (frame: Frame): { top: HeldColour; front: HeldColour } => ({ top: colourOf(frame.face.U), front: colourOf(frame.face.F) });

/** "Yellow on top, green in front" */
export function holdText(frame: Frame): string {
  const { top, front } = holdOf(frame);
  return `${top.name} on top, ${front.name.toLowerCase()} in front`;
}

/** The hold the scramble is lettered for. */
export const scrambleFrame = (choice: GripChoice, solveFrame: Frame): Frame => (choice === "standard" ? IDENTITY_FRAME : solveFrame);

/** Whether the two choices differ at all for this colour (a yellow base is solved as it is scrambled). */
export const gripMatters = (solveFrame: Frame): boolean => solveFrame.id !== IDENTITY_FRAME.id;

/** The turn of the whole cube between two holds ("z2"), "" when they are the same. */
export const regrip = (from: Frame, to: Frame): string => (from.id === to.id ? "" : rotationBetween(from, to));

export type HoldPhase = "scramble" | "solve";

/** The one hold in force: letters, picture and words all use it. */
export const holdFrame = (phase: HoldPhase, choice: GripChoice, solveFrame: Frame): Frame => (phase === "scramble" ? scrambleFrame(choice, solveFrame) : solveFrame);
