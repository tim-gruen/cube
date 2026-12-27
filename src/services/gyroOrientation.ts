/**
 * The smart cube's gyro, the app's side:
 *
 * - The hold: logic/gyroHold takes the readings instead of cubecore's
 *   calibrator (which took a tilted cube for a square one at every start).
 *   What is up comes from gravity. The front comes from the first view it is
 *   shown in, then from every scramble turned to its end (`scrambledIn`), and
 *   "Reset gyro" = held as the view on screen now shows it. The orientation is
 *   absolute (identity = white top, green front).
 * - It outlives the connection: a cube that fell asleep is held as before when
 *   it is back (`followHold`; in memory, a reload starts anew).
 * - Axes: a cube whose brand reports its gyro unlike GAN keeps its own
 *   correction (My cubes / Debug → Gyroscope), applied on connecting.
 * - One GripRecorder per session: the rotations of a solve (SolvePage), the
 *   live grip (Debug).
 */

import { DEFAULT_AXES_SPEC, GripRecorder, IDENTITY, axesFromSpec, type Quat, type SmartCubeSession } from "@wodzik/cubecore/bluetooth";
import type { Face } from "@wodzik/cubecore/core";
import { HoldCalibrator } from "../logic/gyroHold";
import { crossDirection } from "../logic/heldTrack";
import type { TrackSample } from "../logic/orientationTrack";

const holds = new WeakMap<SmartCubeSession, HoldCalibrator>();
const recorders = new WeakMap<SmartCubeSession, GripRecorder>();
/** By cube, the hold of its newest connection. */
const newest = new Map<string, HoldCalibrator>();

/** The session's calibrator, put in place of cubecore's (`gyro` is private: it has no option for this). */
function holdOf(session: SmartCubeSession): HoldCalibrator {
  let h = holds.get(session);
  if (!h) {
    h = new HoldCalibrator(() => performance.now());
    const inside = session as unknown as { gyro: { lastRaw: Quat | null } };
    const first = inside.gyro?.lastRaw;
    inside.gyro = h;
    if (first) h.orientation(first);
    holds.set(session, h);
    session.on("move", () => h!.turned());
  }
  return h;
}

/** On connecting: this cube's axes ("x,y,z" = as GAN), its hold from the connection before, its grips from now on. */
export function followHold(session: SmartCubeSession, cubeId: string | null, axes: string | undefined): void {
  const h = holdOf(session);
  applyAxes(session, axes);
  if (cubeId) {
    const before = newest.get(cubeId);
    const known = before !== h && before?.keep();
    if (known) h.goOnFrom(known);
    newest.set(cubeId, h);
  }
  gripRecorder(session);
}

/** The session's grips (followed from the first call on). */
export function gripRecorder(session: SmartCubeSession): GripRecorder {
  let r = recorders.get(session);
  if (!r) {
    holdOf(session);
    r = new GripRecorder(session);
    recorders.set(session, r);
  }
  return r;
}

/** This cube's axis correction ("x,y,z" = as GAN). */
export function applyAxes(session: SmartCubeSession, spec: string | undefined): void {
  session.setAxes(axesFromSpec(spec || DEFAULT_AXES_SPEC));
}

/** Said by the user: "the cube is held as `shown` now" (identity = white top, green front). */
export function calibrateAs(session: SmartCubeSession, shown: Quat = IDENTITY): void {
  holdOf(session).calibrate(shown);
  recorders.get(session)?.reset();
}

/** First shown in a view that shows it as `shown`: from there, if nothing better is known. */
export function startAs(session: SmartCubeSession, shown: Quat): void {
  const h = holdOf(session);
  if (h.sure) return;
  h.startAs(shown);
  recorders.get(session)?.reset();
}

/** Its scramble was just turned to the end, held as `shown`. */
export function scrambledIn(session: SmartCubeSession, shown: Quat): void {
  if (holdOf(session).scrambledAs(shown)) recorders.get(session)?.reset();
}

/** An F2L is over (from `from` to `to` on the track's clock): `cross` was down all the way. */
export function crossWasDown(session: SmartCubeSession, track: readonly TrackSample[], cross: Face, from: number, to: number): void {
  const down = crossDirection(track, cross, from, to);
  if (down && down.same > 0.75 && holdOf(session).crossWasDown(down.mean)) recorders.get(session)?.reset();
}

/** The front is known on this connection (else it is a guess, and nothing is said about slots "as held"). */
export const isCalibrated = (session: SmartCubeSession) => holdOf(session).sure;

let shownView: Quat = IDENTITY;
/** The gyro view on screen shows the cube in `shown` ("Reset gyro" = held like that); returns the undo. */
export function setShownView(shown: Quat): () => void {
  shownView = shown;
  return () => {
    if (shownView === shown) shownView = IDENTITY;
  };
}
/** "Reset gyro": held as the view on screen shows it now. */
export const resetToShown = (session: SmartCubeSession) => calibrateAs(session, shownView);
