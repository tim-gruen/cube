/** The drawn cube of the algorithm page, with the flat picture of all six sides below it when that is on. */

import { CASE_MOST, CUBE_ROOM, cubeSide, REST } from "../practice/layout";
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
  /** Beside the exercise of a block: one picture. */
  only?: boolean;
  /** The cube is painted for this hold, not turned: everything else on it stays as the algorithm is written. */
  hold: Frame;
}

export function DrillCube({ cubeRef, flatCubeRef, viewPrefs, hold, only = false, stickering, stickeringMaskOrbits, ...view }: Props) {
  const { skin } = useCubeLook();
  const painted = useMemo(() => skinAsHeld(skin, hold), [skin, hold]);
  const mask = { stickering, stickeringMaskOrbits };
  const twice = viewPrefs.backView === "side-by-side" ? 2 : 1;
  const flat = viewPrefs.flatView && !only;
  // the flat one below it takes its share of the height
  const side = flat ? `min(${CASE_MOST}, 57cqh, ${100 / twice}cqw)` : cubeSide(twice, CASE_MOST);
  return (
    <div className={`${REST} ${only ? "" : "max-lg:order-first"}`} data-testid="cube">
      <div className={`${CUBE_ROOM} flex flex-col items-center gap-4 lg:items-end`}>
      <div data-now="cube" className="relative shrink-0" style={{ height: side, width: `calc(${side} * ${twice})` }}>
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
      <div className={`relative aspect-[4/3] min-h-0 flex-1 ${flat ? "" : "hidden"}`}>
        <CubeVisualisation key={stickeringMaskOrbits ? "mask" : "named"} ref={flatCubeRef} visualization="2D" {...mask} skin={painted} dragInput="none" />
      </div>
      </div>
    </div>
  );
}
