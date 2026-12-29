/** The small picture of a case, as its set shows it: before its chosen algorithm. */

import { getDefaultVariant } from "../logic/algGroupConfig";
import { getGroupMeta, resolveDisplayConfig, resolveStickeringProps } from "../services/algGroupRegistry";
import type { AlgorithmCase } from "../types/algorithm";
import { AlgCaseVisualisation } from "./AlgCaseVisualisation";

export function CasePicture({ group, subgroup, kase, className = "size-12" }: { group: string; subgroup?: string; kase?: AlgorithmCase; className?: string }) {
  const alg = kase ? (getDefaultVariant(kase)?.alg ?? "").replace(/[()]/g, "").replace(/\s+/g, " ").trim() : "";
  if (!alg) return <div className={`${className} shrink-0`} />;
  const meta = getGroupMeta(group);
  const display = resolveDisplayConfig(meta, subgroup ? meta?.subgroups?.find((s) => s.id === subgroup)?.displayConfig : undefined, kase?.displayConfigOverride);
  return (
    <div className={`${className} shrink-0`}>
      <AlgCaseVisualisation
        alg={alg}
        visualization={display.cardVisualization}
        cameraLatitude={display.cameraLatitude}
        cameraLongitude={display.cameraLongitude}
        {...resolveStickeringProps(display.stickering)}
        className="size-full"
      />
    </div>
  );
}
