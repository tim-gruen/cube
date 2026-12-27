/**
 * Main 3D cube ref + auxiliary flat (unfolded-net) cube ref, with a `view`
 * facade that fans every imperative call out to both — so the flat player
 * (always mounted by TrainerPanel, merely hidden while its toggle is off)
 * never falls out of sync with the 3D one. Same pattern the Case Trainer
 * established; this hook lets every page reuse it.
 */

import { useMemo, useRef } from "react";
import { type Frame, IDENTITY_FRAME, type State, parseAlg, view as viewOf } from "@wodzik/cubecore/core";
import { heldAlg } from "../logic/frameView";
import type { CubeVisualisationRef } from "../components/CubeVisualisation";

/** `hold`: how the cube is held. The 3D one is turned as a whole (its `orientation`), the flat one cannot be and gets the cube as held. */
export function useCubeViewRefs(hold: Frame = IDENTITY_FRAME) {
  const held = useRef(hold);
  held.current = hold;
  const cubeRef = useRef<CubeVisualisationRef>(null);
  const flatCubeRef = useRef<CubeVisualisationRef>(null);

  const view = useMemo(
    () => ({
      addMove: (move: string) => {
        cubeRef.current?.addMove(move);
        flatCubeRef.current?.addMove(heldAlg(parseAlg(move), held.current));
      },
      reset: () => {
        cubeRef.current?.reset();
        flatCubeRef.current?.reset();
      },
      setState: (state: State) => {
        cubeRef.current?.setState(state);
        flatCubeRef.current?.setState(viewOf(state, held.current));
      },
      setSetupAlgorithm: (setup: string, alg = "") => {
        cubeRef.current?.setSetupAlgorithm(setup, alg);
        flatCubeRef.current?.setSetupAlgorithm(setup, alg);
      },
    }),
    []
  );

  return { cubeRef, flatCubeRef, view };
}
