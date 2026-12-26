/**
 * Solve-mode scrambles on cubecore, from wherever the cube is.
 *
 * Every attempt has an OFFICIAL scramble — a random-state scramble from a
 * solved cube (what's saved, shared, analysed, reused) — and a PATH: the
 * moves that take the cube from its current state (the app-wide
 * SmartCubeSession's, so whatever happened on other pages) to that
 * scrambled state. The path is the session's target, shown and tracked in
 * the scramble bar; with the cube solved (or none connected) it simply IS
 * the official scramble.
 *
 * Scrambled by hand instead (MANUAL_SETUP_DONE, or a non-scratch starting
 * stage)? `settle()` at "ready" finds the official scramble for the state
 * the cube is actually in (inverse of its solution).
 */

import { useCallback, useRef, useState } from "react";
import { type State, applyMoves, formatAlg, invert, solvedState, statesEqual } from "@wodzik/cubecore/core";
import { useSession } from "../state/sessionContext";
import { useSmartCubeConnection } from "./useSmartCube";
import { cubecoreSolver } from "../services/cubecoreSolver";
import { takeScramble } from "../services/scrambleQueue";

export interface UseSolveScrambleReturn {
  /** A new random scramble. */
  generate: () => Promise<void>;
  /** A given scramble (pasted, reused from a past solve). */
  use: (scramble: string) => Promise<void>;
  /** The same scramble again, from wherever the cube is now. */
  rearm: () => Promise<void>;
  /** The cube is where the official scramble leads. */
  isScrambled: () => boolean;
  /** The official scramble for the state the cube is in now — call once scrambling is done. */
  settle: (performed: string) => Promise<void>;
  /** No scramble to follow: the cube is set up by hand (a non-scratch starting stage). */
  manual: () => void;
  /** The official scramble of this attempt ("" until known). */
  official: string;
  isGenerating: boolean;
  error: string | null;
}

export function useSolveScramble(): UseSolveScrambleReturn {
  const { setTarget } = useSession();
  const cube = useSmartCubeConnection();
  const cubeRef = useRef(cube);
  cubeRef.current = cube;
  const officialRef = useRef<{ moves: string; state: State } | null>(null);
  const [official, setOfficial] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setOfficialScramble = (o: { moves: string; state: State } | null) => {
    officialRef.current = o;
    setOfficial(o?.moves ?? "");
  };

  /** Arm the path from the cube's current state to the official scrambled state. */
  const arm = useCallback(
    async (o: { moves: string; state: State }, wanted: () => boolean) => {
      let path = o.moves;
      // Again if the cube was turned, or its state corrected, while the way was looked for.
      for (let tries = 0; tries < 4; tries++) {
        const from = cubeRef.current?.session?.state;
        if (!from || statesEqual(from, solvedState())) {
          path = o.moves;
          break;
        }
        const between = await cubecoreSolver().solveBetween(from, o.state);
        path = between ? formatAlg(between) : o.moves;
        const now = cubeRef.current?.session?.state;
        if (!wanted() || !now || statesEqual(now, from)) break;
      }
      if (!wanted()) return;
      setOfficialScramble(o);
      setTarget(path);
    },
    [setTarget]
  );

  // The last one asked for counts. A cube connected while the first scramble was being made asked for another,
  // and that one replaced the first a moment after it was shown, with the first turns already made.
  const askedRef = useRef(0);
  const newOneRef = useRef(false);
  const run = useCallback(async (job: (wanted: () => boolean) => Promise<void>) => {
    const mine = ++askedRef.current;
    const wanted = () => askedRef.current === mine;
    setIsGenerating(true);
    setError(null);
    try {
      await job(wanted);
    } catch (err) {
      if (wanted()) setError(err instanceof Error ? err.message : "Failed to generate scramble");
    } finally {
      if (wanted()) setIsGenerating(false);
    }
  }, []);

  const generate = useCallback(
    () =>
      run(async (wanted) => {
        newOneRef.current = true;
        try {
          // One is usually ready (services/scrambleQueue) — no wait for the solver's tables.
          await arm(await takeScramble(), wanted);
        } finally {
          if (wanted()) newOneRef.current = false;
        }
      }),
    [run, arm]
  );

  const use = useCallback(
    (scramble: string) => {
      newOneRef.current = false;
      return run((wanted) => arm({ moves: scramble, state: applyMoves(solvedState(), scramble) }, wanted));
    },
    [run, arm]
  );

  const rearm = useCallback(async () => {
    // A new one on its way starts from wherever the cube is by then.
    if (newOneRef.current) return;
    if (officialRef.current) await run((wanted) => arm(officialRef.current!, wanted));
    else setTarget("");
  }, [run, arm, setTarget]);

  const manual = useCallback(() => {
    askedRef.current++;
    newOneRef.current = false;
    setIsGenerating(false);
    setOfficialScramble(null);
    setTarget("");
  }, [setTarget]);

  const isScrambled = useCallback(() => {
    const now = cubeRef.current?.session?.state;
    return !!now && !!officialRef.current && statesEqual(officialRef.current.state, now);
  }, []);

  const settle = useCallback(async (performed: string) => {
    const now = cubeRef.current?.session?.state;
    if (!now) {
      // No cube: nothing to check — the scramble shown (or done by hand from solved) it is.
      if (!officialRef.current && performed.trim()) setOfficialScramble({ moves: performed, state: applyMoves(solvedState(), performed) });
      return;
    }
    if (officialRef.current && statesEqual(officialRef.current.state, now)) return;
    const solution = await cubecoreSolver().solve(now);
    setOfficialScramble(solution ? { moves: formatAlg(invert(solution)), state: now } : null);
  }, []);

  return { generate, use, rearm, isScrambled, settle, manual, official, isGenerating, error };
}

