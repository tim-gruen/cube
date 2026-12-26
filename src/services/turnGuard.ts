/**
 * Turns the cube's Bluetooth lost, given to the page once and at once.
 *
 * A turn's message can get lost. The cube's next state report then already
 * holds that turn, and most cubes send the turn again a moment later. Taken as
 * they come, the report is a jump the page never saw a turn for (the scramble
 * is planned again) and the turn sent again counts twice: the bar asks to undo
 * a turn nobody made, and every turn after it is wrong until the next report.
 *
 * So a report that is ahead of the turns waits HOLD_MS for them. If they come,
 * there was nothing to report. If not, and only one or two are missing, they
 * are given to the page as turns, at the time of the report; further apart the
 * report goes through as it is. Either way those turns are in it: when the
 * cube sends them after all they are left out.
 *
 * After a lost turn a GAN's driver keeps back all that follow until that one
 * has come. So what arrives late can be many turns, also ones with a time of
 * their own (from before the report), and the turns missing are the last ones:
 * up to six can be told. Other cubes go on after a lost turn. There three or
 * more missing turns can be one lost earlier (R' U R for a lost U before R),
 * and are not made up.
 *
 * Everything else goes through untouched: a first report, the one that "Mark
 * as solved" asks for. Only a report that was overtaken by a turn (it shows
 * the cube as it was a moment ago, in fast turning several turns back) is left
 * out.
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

const moveOf = (e: CubeEvent) => parseAlg((e.move ?? "").replace(/’/g, "'"))[0] as Move | undefined;

/** Whether `move` is one of the one or two turns from `at` to `to`. */
function leadsTo(at: State, move: Move, to: State): boolean {
  const after = applyMove(at, move);
  return statesEqual(after, to) || (turnsBetween(at, to)?.length === 2 && turnsBetween(after, to)?.length === 1);
}

/** Every state up to three quarter turns from `from`, by the turns to it, the nearest first. */
function near(from: State): Map<string, Move[]> {
  const found = new Map<string, Move[]>([[from.join(), []]]);
  let edge: [State, Move[]][] = [[from, []]];
  for (let depth = 0; depth < 3; depth++) {
    const next: typeof edge = [];
    for (const [state, turns] of edge)
      for (const m of QUARTERS) {
        const s = applyMove(state, m);
        const key = s.join();
        if (found.has(key)) continue;
        found.set(key, [...turns, m]);
        next.push([s, [...turns, m]]);
      }
    edge = next;
  }
  return found;
}

/**
 * The up to six quarter turns from `a` to `b`, or null. So few that there is
 * hardly ever a second answer: another order only of opposite sides, another
 * direction only of half turns.
 */
export function wayBetween(a: State, b: State): Move[] | null {
  const from = near(a);
  let best: Move[] | null = null;
  for (const [key, back] of near(b)) {
    const there = from.get(key);
    if (there && (!best || there.length + back.length < best.length)) best = [...there, ...back.map((m) => ({ ...m, amount: -m.amount }) as Move).reverse()];
  }
  return best;
}

/** Settles with a session's first report of where the cube is. */
const firstReports = new WeakMap<SmartCubeSession, Promise<void>>();
const reported = new WeakSet<SmartCubeSession>();

/** Whether the cube itself has said where it is, on this connection (`guardTurns` was called on it). */
export const stateReported = (session: SmartCubeSession): boolean => reported.has(session);

/** Waits until it has, no longer than `ms`, and not for a cube that broke off again. */
export async function awaitReport(session: SmartCubeSession, ms = 1500): Promise<void> {
  if (!session.info.capabilities.facelets) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let off = () => {};
  await Promise.race([
    firstReports.get(session),
    new Promise<void>((ok) => {
      timer = setTimeout(ok, ms);
      off = session.on("disconnect", () => ok());
    }),
  ]);
  off();
  clearTimeout(timer);
}

export function guardTurns(session: SmartCubeSession): SmartCubeSession {
  let said = () => {};
  firstReports.set(session, new Promise((ok) => (said = ok)));
  const inner = session as unknown as { onEvent: (e: CubeEvent) => void };
  const pass = inner.onEvent.bind(session);
  const keepsBack = session.info.protocol.id.startsWith("gan");
  /** Where the cube is by its own account: its last report and the turns since. */
  let at: State | null = null;
  /** A report that is ahead of the turns. `since`: when the first such report came. */
  let held: { report: CubeEvent; state: State; since: number; timer: ReturnType<typeof setTimeout> } | null = null;
  /** Where it was before each of the turns of a moment ago. */
  let recent: { at: number; before: State }[] = [];
  /**
   * The page was taken from `from` to `to` by a report up to `time`; the cube
   * may still send the turns between. `seen`: those it sent so far.
   */
  let ahead: { from: State; to: State; time: number; near: boolean; seen: CubeEvent[] } | null = null;
  /** The latest turn given to the page: none is given for a time before it. */
  let last = -Infinity;

  const drop = () => {
    clearTimeout(held?.timer);
    held = null;
  };
  const turn = (e: CubeEvent, move: Move) => {
    if (at) {
      recent = [...recent.filter((r) => e.timestamp - r.at < OVERTAKEN_MS), { at: e.timestamp, before: at }];
      at = applyMove(at, move);
    }
    last = Math.max(last, e.timestamp);
    pass(e);
  };
  const settle = () => {
    if (!held || !at) return;
    const { report, state, since } = held;
    drop();
    const missing = (keepsBack ? wayBetween : turnsBetween)(at, state);
    ahead = { from: ahead?.from ?? at, to: state, time: report.timestamp, near: !ahead && !!missing && missing.length <= 2, seen: ahead?.seen ?? [] };
    at = state;
    const probe = turnProbe();
    if (probe) probe.data.filledIn += missing?.length ?? 0;
    last = Math.max(last, since);
    for (const m of missing ?? [])
      pass({ type: "MOVE", timestamp: last, localTimestamp: null, cubeTimestamp: null, move: formatMove(m) });
    pass(report);
  };
  /** Turns taken for ones already given were new ones after all. */
  const release = () => {
    const seen = ahead?.seen ?? [];
    ahead = null;
    for (const e of seen) turn(e, moveOf(e)!);
  };
  /** Sent again, or kept back since before `time`: a report from then has it already. */
  const isLate = (e: CubeEvent, time: number) => e.localTimestamp === null || (keepsBack && e.timestamp <= time);

  session.on("state", (e) => {
    if (e.reason === "facelets") {
      const probe = turnProbe();
      // The first report of a connection says where the cube is: nothing was lost.
      if (probe && reported.has(session)) probe.data.corrected++;
    }
    if (e.reason !== "reset") return;
    drop();
    at = null;
    recent = [];
    ahead = null;
  });

  const take = (e: CubeEvent) => {
    if (e.type === "MOVE") {
      const move = moveOf(e);
      if (!move) return pass(e);
      if (ahead) {
        if (isLate(e, ahead.time)) {
          ahead.seen.push(e);
          const now = ahead.seen.reduce((s, x) => applyMove(s, moveOf(x)!), ahead.from);
          if (statesEqual(now, ahead.to)) ahead = null;
          else if (ahead.near && !turnsBetween(now, ahead.to)) release();
          return;
        }
        ahead = null;
      }
      // the cube went on without sending the lost ones: they come first
      if (held && at && !isLate(e, held.report.timestamp) && !leadsTo(at, move, held.state)) {
        settle();
        ahead = null;
      }
      turn(e, move);
      if (held && at && statesEqual(at, held.state)) drop();
      return;
    }
    if (e.type === "FACELETS") {
      const state = stateFromFacelets(e.facelets ?? "");
      if (!state) return pass(e);
      if (ahead?.seen.length && statesEqual(ahead.seen.reduce((s, x) => applyMove(s, moveOf(x)!), ahead.to), state)) release();
      if (at && !statesEqual(at, state)) {
        if (recent.some((r) => e.timestamp - r.at < OVERTAKEN_MS && statesEqual(r.before, state))) return;
        if (held) held = { ...held, report: e, state };
        else held = { report: e, state, since: e.timestamp, timer: setTimeout(settle, HOLD_MS) };
        return;
      }
      drop();
      at = state;
      pass(e);
      reported.add(session);
      return said();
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
