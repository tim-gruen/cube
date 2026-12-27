/**
 * How the cube is held in the algorithm drill.
 *
 * An algorithm is written for whoever holds the cube ("R" is the face on the
 * right), a smart cube names its faces by their colour. Someone who solves with
 * yellow on top turns the orange face for an R. So every turn is lettered for
 * the holder as it comes in, and everything after that (the session, the bar,
 * its arrows, what to undo, the drawn cube) speaks the holder's letters.
 *
 * The colour on the bottom is a setting. Which side is in front nobody says,
 * and it may be any of four, so the turns tell: when they make no sense from
 * the hold assumed but do from another, that is the hold (`followHold`).
 * A turn that is simply wrong makes sense from no hold, or only for a moment;
 * the more reason there is to trust the present hold, the more turns another
 * one has to explain before it is believed.
 *
 * Pure.
 */

import "../sameSideTwice";
import { FACES, FRAMES, type Face, type Frame, SequenceTracker, parseAlg, solvedState } from "@wodzik/cubecore/core";
import type { Skin } from "@wodzik/cubecore/skin";
import type { Orientation } from "../../types/cube";
import { orientationToFrame } from "../cubecoreSequence";
import { finalOrientationAfterAlg, identityOrientation } from "../moveParser";

/** A turn as the cube reports it ("L'"), lettered for the holder of `frame`. */
export function heldMove(move: string, frame: Frame): string {
  const held = FACES.find((f) => frame.face[f] === move[0]);
  return held ? held + move.slice(1) : move;
}

/** Turns without those taken back at once: after "F F' R" the hands have done R. */
export function withoutUndone(moves: readonly string[]): string[] {
  const out: string[] = [];
  const quarters = (m: string) => (m.includes("2") ? 2 : m.includes("'") ? 3 : 1);
  for (const m of moves) {
    const last = out.at(-1);
    if (last?.[0] !== m[0]) {
      out.push(m);
      continue;
    }
    out.pop();
    const n = (quarters(last) + quarters(m)) % 4;
    if (n) out.push(m[0] + ["", "", "2", "'"][n]);
  }
  return out;
}

/** Whether these turns, held so, are the start of the algorithm. */
function fits(notation: string, orientation: Orientation | undefined, moves: readonly string[], frame: Frame): boolean {
  const tracker = new SequenceTracker(notation, solvedState(), { frame: orientationToFrame(orientation) });
  for (const m of moves) for (const t of parseAlg(heldMove(m, frame))) if (tracker.push(t).undo.length) return false;
  return true;
}

/** Turns another front side has to explain once the present one has proved itself. */
const TURNS_TO_DOUBT = 3;
/** Turns another colour on top has to explain. */
const TURNS_FOR_ANOTHER_TOP = 4;

export interface HoldQuestion {
  notation: string;
  /** The session's (centres moved by an earlier algorithm). */
  orientation?: Orientation;
  /** The attempt so far, as the cube reports it. */
  moves: readonly string[];
  current: Frame;
  /** An algorithm has been done to its end in the present hold. */
  proved: boolean;
  /** Holds to expect besides it: after an algorithm that ends with the cube turned. */
  likely?: readonly Frame[];
}

/** The hold the turns speak for; the present one unless there is reason to change. */
export function followHold({ notation, orientation, moves, current, proved, likely = [] }: HoldQuestion): Frame {
  const done = withoutUndone(moves);
  if (!done.length || fits(notation, orientation, done, current)) return current;
  const found = (frames: readonly Frame[], turns: number) => (done.length >= turns ? frames.find((f) => f.id !== current.id && fits(notation, orientation, done, f)) : undefined);
  return (
    found(likely, 1) ??
    found(FRAMES.filter((f) => f.face.D === current.face.D), proved ? TURNS_TO_DOUBT : 1) ??
    found(FRAMES, TURNS_FOR_ANOTHER_TOP) ??
    current
  );
}

/**
 * How the cube is held after the turns, when the hands do not turn it back:
 * another way if they are written with a rotation that is not undone. `from`:
 * how it is held for the first of them (a part from the middle of an algorithm).
 */
export function holdAfter(notation: string, frame: Frame, from: Orientation = identityOrientation()): Frame {
  const to = finalOrientationAfterAlg(notation, from);
  return orientationToFrame(Object.fromEntries(FACES.map((f) => [from[f], frame.face[to[f]]])) as unknown as Orientation);
}

/** The hold in the middle of an algorithm, begun in `frame`, where its rotations have come to `orientation`. */
export const holdWithin = (frame: Frame, orientation: Orientation): Frame => orientationToFrame(Object.fromEntries(FACES.map((f) => [f, frame.face[orientation[f]]])) as unknown as Orientation);

const sixOf = (colours: readonly string[], frame: Frame) => FACES.map((f) => colours[FACES.indexOf(frame.face[f])]) as unknown as Skin["stickers"]["colors"];

/**
 * The cube painted as its holder sees it, instead of turned: the case, its
 * mask, the camera and the turns stay as the algorithm is written, and white
 * is at the bottom all the same. Logos and the like stay on their colour.
 */
export function skinAsHeld(skin: Skin, frame: Frame): Skin {
  if (frame.id === 0) return skin;
  const heldFace = (f: Face) => FACES.find((c) => frame.face[c] === f)!;
  const place = <T extends { select: { faces?: readonly Face[]; stickers?: readonly number[] } }>(xs: readonly T[] | undefined) =>
    xs?.map((x) => ({
      ...x,
      select: {
        ...x.select,
        ...(x.select.faces && { faces: x.select.faces.map(heldFace) }),
        ...(x.select.stickers && { stickers: x.select.stickers.map((s) => frame.map.indexOf(s)) }),
      },
    }));
  const hints = <H extends { colors?: Skin["hints"]["colors"] }>(h: H): H => (h.colors ? { ...h, colors: sixOf(h.colors, frame) } : h);
  const theme = (t: NonNullable<Skin["themes"]>["light"]) => t && { ...t, ...(t.hints && { hints: hints(t.hints) }) };
  return {
    ...skin,
    stickers: { ...skin.stickers, colors: sixOf(skin.stickers.colors, frame) },
    hints: hints(skin.hints),
    ...(skin.decals && { decals: place(skin.decals) }),
    ...(skin.features && { features: place(skin.features) }),
    ...(skin.themes && { themes: { light: theme(skin.themes.light), dark: theme(skin.themes.dark) } }),
  };
}
