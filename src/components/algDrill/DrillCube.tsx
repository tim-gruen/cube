/** The drawn cube of the algorithm page, with the flat picture of all six sides below it when that is on. */

import { type RefObject, useMemo } from "react";
import type { Frame } from "@wodzik/cubecore/core";
import type { CaseViewPrefs } from "../../hooks/useCaseViewPrefs";
import { useCubeLook } from "../../hooks/useCubeLook";
import { skinAsHeld } from "../../logic/algDrill/hold";
import { CubeVisualisation, type CubeVisualisationProps, type CubeVisualisationRef } from "../CubeVisualisation";

interface Props extends Pick<CubeVisualisationProps, "visualization" | "stickering" | "stickeringMaskOrbits" | "cameraLatitude" | "cameraLongitude"> {
  cubeRef: RefObject<CubeVisualisationRef | null>;
  flatCubeRef: RefObject<CubeVisualisationRef | null>;
  viewPrefs: CaseViewPrefs;
  /** The cube is painted for this hold, not turned: everything else on it stays as the algorithm is written. */
  hold: Frame;
}

export function DrillCube({ cubeRef, flatCubeRef, viewPrefs, hold, stickering, stickeringMaskOrbits, ...view }: Props) {
  const { skin } = useCubeLook();
  const painted = useMemo(() => skinAsHeld(skin, hold), [skin, hold]);
  const mask = { stickering, stickeringMaskOrbits };
  return (
    <div className="w-full max-w-[27rem] mx-auto lg:-mt-16 flex flex-col gap-6" data-testid="cube">
      <div className={`relative w-full ${viewPrefs.backView === "side-by-side" ? "aspect-[2/1]" : "aspect-square"}`}>
        <CubeVisualisation
          // a mask once set stays with the player: another way of masking needs a new one
          key={stickeringMaskOrbits ? "mask" : "named"}
          ref={cubeRef}
          {...view}
          {...mask}
          skin={painted}
          paintedFor={hold}
          followGyro
          hintFacelets={viewPrefs.backStickers ? "floating" : "none"}
          hintFaceletsElevation={viewPrefs.hintElevation}
          backView={viewPrefs.backView}
        />
      </div>
      <div className={`relative w-full aspect-[4/3] ${viewPrefs.flatView ? "" : "hidden"}`}>
        <CubeVisualisation key={stickeringMaskOrbits ? "mask" : "named"} ref={flatCubeRef} visualization="2D" {...mask} skin={painted} dragInput="none" />
      </div>
    </div>
  );
}
