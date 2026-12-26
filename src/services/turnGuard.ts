/**
 * Turns the cube's Bluetooth lost, given to the page once and at once.
 *
 * A turn's message can get lost. The cube's next state report then already
 * holds that turn, and most cubes send the turn again a moment later. Taken as
 * they come, the report is a jump the page never saw a turn for (the scramble
 * is planned again) and the turn sent again counts twice: the bar asks to undo
 * a turn nobody made, and every turn after it is wrong until the next report.
 *
 * So a report that is one or two turns ahead waits HOLD_MS for those turns.
 * If they come, there was nothing to report. If not, they are given to the
 * page as turns, at the time of the report, and left out when the cube sends
 * them after all. Everything else goes through untouched: a first report, one
 * further ahead, the one that "Mark as solved" asks for. Only a report that
 * was overtaken by a turn (it shows the cube as it was a moment ago, in fast turning several turns back) is left out.
 *
 * It sits in front of cubecore's session by replacing its `onEvent`, which is
 * private there: the session opens the connection itself and offers no place
 * for a filter. This belongs in cubecore.
 */

import { applyMove, formatMove, type Move, parseAlg, type State, stateFromFacelets, statesEqual } from "@wodzik/cubecore/core";
import { turnProbe } from "./turnProbe";
import type { SmartCubeSession } from "@wodzik/cubecore/bluetooth";

/** The cube answers a request for a lost turn well within this. */
export const HOLD_MS = 250;
/** A report this soon after a turn may be from before it. */
const OVERTAKEN_MS = 300;

interface CubeEvent {
  type: string;
  timestamp: number;
  localTimestamp?: number | null;
  cubeTimestamp?: number | null;
  move?: string;
  facelets?: string;
}

const QUARTERS: Move[] = parseAlg("U U' R R' F F' D D' L L' B B'") as Move[];

/** The one or two quarter turns from `a` to `b`; null: they are the same, or further apart. */
export function turnsBetween(a: State, b: State): Move[] | null {
  if (statesEqual(a, b)) return null;
  const after = QUARTERS.map((m) => applyMove(a, m));
  const one = after.findIndex((s) => statesEqual(s, b));
  if (one >= 0) return [QUARTERS[one]];
  for (let i = 0; i < after.length; i++) for (const m of QUARTERS) if (statesEqual(applyMove(after[i], m), b)) return [QUARTERS[i], m];
  return null;
}

export function guardTurns(session: SmartCubeSession): SmartCubeSession {
  const inner = session as unknown as { onEvent: (e: CubeEvent) => void };
  const pass = inner.onEvent.bind(session);
  /** Where the cube is by its own account: its last report and the turns since. */
  let at: State | null = null;
  let held: { report: CubeEvent; state: State; missing: Move[]; timer: ReturnType<typeof setTimeout> } | null = null;
  /** Where it was before each of the turns of a moment ago. */
  let recent: { at: number; before: State }[] = [];
  /** Given to the page for the cube: it may still send them. */
  let given: string[] = [];

  const drop = () => {
    clearTimeout(held?.timer);
    held = null;
  };
  const settle = () => {
    if (!held) return;
    const { report, state, missing } = held;
    drop();
    at = state;
    given = missing.map((m) => formatMove(m));
    const probe = turnProbe();
    if (probe) probe.data.filledIn += given.length;
    for (const move of given) pass({ type: "MOVE", timestamp: report.timestamp, localTimestamp: null, cubeTimestamp: null, move });
    pass(report);
  };

  session.on("state", (e) => {
    if (e.reason === "facelets") {
      const probe = turnProbe();
      if (probe) probe.data.corrected++;
    }
    if (e.reason !== "reset") return;
    drop();
    at = null;
    recent = [];
    given = [];
  });

  const take = (e: CubeEvent) => {
    if (e.type === "MOVE") {
      const [move] = parseAlg((e.move ?? "").replace(/’/g, "'"));
      if (!move) return pass(e);
      const name = formatMove(move);
      // drivers give a turn sent again no time of its own
      const again = e.localTimestamp === null;
      if (again && given.includes(name)) {
        given.splice(given.indexOf(name), 1);
        return;
      }
      if (!again) {
        given = [];
        // the cube went on without sending the lost ones: they come first
        if (held && formatMove(held.missing[0]) !== name) settle();
      }
      if (at) {
        recent = [...recent.filter((r) => e.timestamp - r.at < OVERTAKEN_MS), { at: e.timestamp, before: at }];
        at = applyMove(at, move);
      }
      if (held && at) {
        if (statesEqual(at, held.state)) drop();
        else held.missing = turnsBetween(at, held.state) ?? held.missing;
      }
      return pass(e);
    }
    if (e.type === "FACELETS") {
      const state = stateFromFacelets(e.facelets ?? "");
      if (!state) return pass(e);
      if (at && !statesEqual(at, state) && recent.some((r) => e.timestamp - r.at < OVERTAKEN_MS && statesEqual(r.before, state))) return;
      const missing = at && turnsBetween(at, state);
      if (missing) {
        if (held) held = { ...held, state, missing };
        else held = { report: e, state, missing, timer: setTimeout(settle, HOLD_MS) };
        held.report = { ...e, timestamp: held.report.timestamp };
        return;
      }
      drop();
      at = state;
      return pass(e);
    }
    if (e.type === "DISCONNECT") drop();
    pass(e);
  };
  inner.onEvent = (e) => {
    const probe = turnProbe();
    if (probe) probe.message(e, () => take(e));
    else take(e);
  };
  return session;
}
