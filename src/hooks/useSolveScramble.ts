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
 * the cube is actually in (inverse of its solution). The solver may take
 * longer than the solve. Until it has answered there is no official scramble,
 * and `begun()` says what the attempt started from: the scramble shown belongs
 * to another state.
 */

import { useCallback, useRef, useState } from "react";
import { type State, applyMoves, formatAlg, invert, solvedState, statesEqual } from "@wodzik/cubecore/core";
import { useSession } from "../state/sessionContext";
import { useSmartCubeConnection } from "./useSmartCube";
import { cubecoreSolver } from "../services/cubecoreSolver";
import { type ReadyScramble, takeScramble } from "../services/scrambleQueue";

export interface Begun {
  state: State;
  found: Promise<string | null>;
}

export interface UseSolveScrambleReturn {
  /** A new random scramble; `take`: from somewhere else than usual (services/crossSolves). The one shown until then is gone at once if it is of another kind. */
  generate: (take?: () => Promise<ReadyScramble>) => Promise<void>;
  /** A given scramble (pasted, reused from a past solve). */
  use: (scramble: string) => Promise<void>;
  /** The same scramble again, from wherever the cube is now. */
  rearm: () => Promise<void>;
  /** The cube is where the official scramble leads. */
  isScrambled: () => boolean;
  /** The official scramble for the state the cube is in now — call once scrambling is done. */
  settle: (performed: string) => Promise<void>;
  /** An attempt scrambled by hand whose official scramble is not known yet: where the cube was, and the scramble once it is found (null: it was not). Null: `official` is right. */
  begun: () => Begun | null;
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

  const begunRef = useRef<Begun | null>(null);
  const begun = useCallback(() => begunRef.current, []);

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
      begunRef.current = null;
      setOfficialScramble(o);
      setTarget(path);
    },
    [setTarget]
  );

  // The last one asked for counts. A cube connected while the first scramble was being made asked for another,
  // and that one replaced the first a moment after it was shown, with the first turns already made.
  const askedRef = useRef(0);
  const newOneRef = useRef(false);
  /** Where the last new one came from. */
  const takeRef = useRef<() => Promise<ReadyScramble>>(takeScramble);
  /** The cube is set up by hand every time: no scramble is shown. */
  const manualRef = useRef(false);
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
    (take: () => Promise<ReadyScramble> = takeScramble) => {
      if (take !== takeRef.current) {
        // Turning on along the old one would lead to a solve of the wrong kind.
        begunRef.current = null;
        setOfficialScramble(null);
        setTarget("");
      }
      takeRef.current = take;
      return run(async (wanted) => {
        newOneRef.current = true;
        manualRef.current = false;
        try {
          // One is usually ready (services/scrambleQueue) — no wait for the solver's tables.
          await arm(await take(), wanted);
        } finally {
          if (wanted()) newOneRef.current = false;
        }
      });
    },
    [run, arm, setTarget]
  );

  const use = useCallback(
    (scramble: string) => {
      newOneRef.current = false;
      manualRef.current = false;
      return run((wanted) => arm({ moves: scramble, state: applyMoves(solvedState(), scramble) }, wanted));
    },
    [run, arm]
  );

  const rearm = useCallback(async () => {
    // A new one on its way starts from wherever the cube is by then.
    if (newOneRef.current) return;
    // Scrambled by hand, and it was turned before anybody knew that scramble: there is none to go back to.
    if (!officialRef.current && begunRef.current && !manualRef.current) return generate(takeRef.current);
    if (officialRef.current) await run((wanted) => arm(officialRef.current!, wanted));
    else setTarget("");
  }, [run, arm, setTarget, generate]);

  const manual = useCallback(() => {
    askedRef.current++;
    newOneRef.current = false;
    manualRef.current = true;
    setIsGenerating(false);
    begunRef.current = null;
    setOfficialScramble(null);
    setTarget("");
  }, [setTarget]);

  const isScrambled = useCallback(() => {
    const now = cubeRef.current?.session?.state;
    const there = officialRef.current ?? begunRef.current;
    return !!now && !!there && statesEqual(there.state, now);
  }, []);

  const settle = useCallback(async (performed: string) => {
    begunRef.current = null;
    const now = cubeRef.current?.session?.state;
    if (!now) {
      // No cube: nothing to check — the scramble shown (or done by hand from solved) it is.
      if (!officialRef.current && performed.trim()) setOfficialScramble({ moves: performed, state: applyMoves(solvedState(), performed) });
      return;
    }
    if (officialRef.current && statesEqual(officialRef.current.state, now)) return;
    // What is shown led somewhere else.
    setOfficialScramble(null);
    const found = cubecoreSolver()
      .solve(now)
      .then((solution) => (solution ? formatAlg(invert(solution)) : null))
      .catch(() => null);
    const mine = { state: now, found };
    begunRef.current = mine;
    const moves = await found;
    // The next attempt may be on by now, with a scramble of its own.
    if (moves === null || begunRef.current !== mine) return;
    begunRef.current = null;
    setOfficialScramble({ moves, state: now });
  }, []);

  return { generate, use, rearm, isScrambled, settle, begun, manual, official, isGenerating, error };
}

