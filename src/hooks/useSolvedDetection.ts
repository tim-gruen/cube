/**
 * Cube-solved detection → signalSolved(), from the smart cube's tracked
 * state (cubecore SmartCubeSession) — exact and immediate, stamped with the
 * move that solved it. (Asking the 3D view instead lagged behind its own
 * animation of the last move: a quick final turn was missed and the timer
 * kept running.)
 *
 * The last turn can get lost on the way. Then no turn ever arrives that solves
 * the cube, only its own report that it is solved, and the clock would run on
 * for ever. So a report counts too, after LOST_TURN_MS, in which the cube may
 * still send the turn again: with that turn's time if it came, else with the
 * report's, which is a little late.
 *
 * Active ONLY in solve mode's "active" phase with "cube-solved" enabled as a stop method.
 */

import { useEffect, useRef } from "react";
import { isSolved } from "@wodzik/cubecore/core";
import { useSession } from "../state/sessionContext";
import { useSmartCubeConnection } from "./useSmartCube";

/** A turn the cube has to send again may come this long after the report that already holds it. */
const LOST_TURN_MS = 1500;

export function useSolvedDetection(): void {
  const { state, signalSolved } = useSession();
  const cube = useSmartCubeConnection();
  const signalSolvedRef = useRef(signalSolved);
  signalSolvedRef.current = signalSolved;

  const moveCount = state.moveLog.length;
  const last = state.moveLog[moveCount - 1];

  useEffect(() => {
    if (state.phase !== "active") return;
    if (state.config.mode !== "solve") return;
    if (!state.config.stopMethod.includes("cube-solved")) return;
    if (moveCount === 0 || !cube?.session) return;
    if (isSolved(cube.session.state)) signalSolvedRef.current(last?.timestamp);
  }, [moveCount, last, state.phase, state.config.mode, state.config.stopMethod, cube?.session]);

  const lastRef = useRef(last);
  lastRef.current = last;
  const session = cube?.session;
  const watching = state.phase === "active" && state.config.mode === "solve" && state.config.stopMethod.includes("cube-solved");
  useEffect(() => {
    if (!watching || !session) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = session.on("state", (e) => {
      if (e.reason === "move" || timer !== undefined || !lastRef.current || !isSolved(e.state)) return;
      const at = performance.now();
      const seen = lastRef.current;
      timer = setTimeout(() => signalSolvedRef.current(lastRef.current && lastRef.current !== seen ? lastRef.current.timestamp : at), LOST_TURN_MS);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [watching, session]);
}
