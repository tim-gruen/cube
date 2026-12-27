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
 * - The readings of the last minutes: how a try in a trainer was held and which
 *   of its turns took two layers (`holdOfTry`, logic/heldTurns). A solve keeps
 *   its track and is read when it is looked at (services/solveTracks).
 */

import { DEFAULT_AXES_SPEC, GripRecorder, IDENTITY, axesFromSpec, type Quat, type SmartCubeSession } from "@wodzik/cubecore/bluetooth";
import type { Face } from "@wodzik/cubecore/core";
import { HoldCalibrator } from "../logic/gyroHold";
import { crossDirection, readTry } from "../logic/heldTrack";
import { TrackSampler, type TrackSample } from "../logic/orientationTrack";
import type { SolveRecord } from "../types/solve";

const holds = new WeakMap<SmartCubeSession, HoldCalibrator>();
const recorders = new WeakMap<SmartCubeSession, GripRecorder>();
/** The readings since the hold was last put right, by the page clock. */
const readings = new WeakMap<SmartCubeSession, TrackSampler>();
/** The older half goes when there are more: ten minutes, and no try takes that long. */
const READINGS = 8000;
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
    readings.set(session, new TrackSampler());
    session.on("orientation", (q) => {
      const kept = readings.get(session)!;
      kept.push(performance.now(), q);
      if (kept.samples.length > READINGS) kept.samples.splice(0, READINGS / 2);
    });
  }
  return r;
}
/** The hold was put right: what was read before says something else. */
const beginAnew = (session: SmartCubeSession) => {
  recorders.get(session)?.reset();
  if (readings.has(session)) readings.set(session, new TrackSampler());
};

/** What a try was, for `holdOfTry`. */
export interface TryTurns {
  moves: readonly { move: string; timestamp: number }[];
  /** When its clock began. */
  startTime: number;
  /** The side that is down. */
  down: Face;
  /** From this turn on nobody turns the whole cube over (logic/heldTurns). */
  inside: number;
  /** The algorithms it may have been done with. */
  algs?: readonly string[];
}
/** Readings from before the first turn belong to it as well; one arrives a moment after what it shows. */
const BEFORE_MS = 800;
const LATE_MS = 200;
/** How a try that is just over was held, and its two-layer turns; from settled holds alone where the readings say too little. Null: nothing known. */
export function holdOfTry(session: SmartCubeSession, { moves, startTime, down, inside, algs = [] }: TryTurns): Required<Pick<SolveRecord, "startRotation" | "rotations">> | null {
  if (!moves.length) return null;
  const recorder = gripRecorder(session);
  const [first, last] = [moves[0].timestamp, moves.at(-1)!.timestamp];
  const track = readings.get(session)!.samples.filter((s) => s.t >= first - BEFORE_MS && s.t <= last + LATE_MS).map(({ t, q }) => ({ t: t - startTime, q }));
  const read = readTry({ track, moves: moves.map((m) => ({ move: m.move, relativeMs: m.timestamp - startTime })), cross: down, inside, steps: algs.length ? [{ from: 0, algs }] : [] });
  if (read) return { startRotation: read.startRotation, rotations: read.rotations };
  const at = recorder.moveNumberAt(first);
  return at === null ? null : recorder.forMoves(at, moves.length, startTime);
}

/** This cube's axis correction ("x,y,z" = as GAN). */
export function applyAxes(session: SmartCubeSession, spec: string | undefined): void {
  session.setAxes(axesFromSpec(spec || DEFAULT_AXES_SPEC));
}

/** Said by the user: "the cube is held as `shown` now" (identity = white top, green front). */
export function calibrateAs(session: SmartCubeSession, shown: Quat = IDENTITY): void {
  holdOf(session).calibrate(shown);
  beginAnew(session);
}

/** First shown in a view that shows it as `shown`: from there, if nothing better is known. */
export function startAs(session: SmartCubeSession, shown: Quat): void {
  const h = holdOf(session);
  if (h.sure) return;
  h.startAs(shown);
  beginAnew(session);
}

/** Its scramble was just turned to the end, held as `shown`. */
export function scrambledIn(session: SmartCubeSession, shown: Quat): void {
  if (holdOf(session).scrambledAs(shown)) beginAnew(session);
}

/** An F2L is over (from `from` to `to` on the track's clock): `cross` was down all the way. */
export function crossWasDown(session: SmartCubeSession, track: readonly TrackSample[], cross: Face, from: number, to: number): void {
  const down = crossDirection(track, cross, from, to);
  if (down && down.same > 0.75 && holdOf(session).crossWasDown(down.mean)) beginAnew(session);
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
