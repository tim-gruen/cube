/**
 * Friendlier row headings for LBL's 2-look OLL/PLL sub-stages — raw ids
 * like "oll-first"/"pll-corners" read as opaque strings otherwise. Used by
 * SolveAnalysis (the plain per-stage list) and its stage scorecard (rows of
 * methods other than CFOP) — both from the SAME stage ids, so the SAME
 * mapping.
 *
 * "oll-first"/"oll-second" are a fixed, stable PAIR OF IDS (2-look OLL is
 * commonly taught either order, so there's no single fixed identity for
 * "the first OLL milestone" — see lblStages.ts), but each carries a
 * `detail` ("corners" or "edges") recorded at the moment it actually
 * completed — the id says WHEN, the detail says WHAT. "pll-corners" is
 * always corners specifically (PLL's corner-then-edge order isn't
 * flexible, so no detail needed); "pll-edges" likewise always means
 * edges. Every other stage id gets its plain name (Cross, Pair 1, OLL);
 * CFOP's "oll"/"pll" are deliberately not in this map: LBL's split stages
 * use their own "-first"/"-second"/"-corners"/"-edges" ids
 * specifically so they never collide with CFOP's single-stage names here.
 */
import { stageGroupLabel } from "./stageGroups";

const OLL_DETAIL_LABELS: Record<string, string> = {
  corners: "Orient corners",
  edges: "Orient edges",
};

const STAGE_DESCRIPTIONS: Record<string, string> = {
  fb: "First block",
  sb: "Second block",
  cmll: "CMLL",
  lse: "Last six edges",
  "pll-corners": "Permute corners",
  "pll-edges": "Permute edges",
};

export function stageDescription(stage: string, detail?: string): string {
  if (stage === "oll-first" || stage === "oll-second") {
    return (detail && OLL_DETAIL_LABELS[detail]) ?? "Orient corners/edges";
  }
  const pair = /^f2l-(\d)$/.exec(stage);
  return STAGE_DESCRIPTIONS[stage] ?? (pair ? `Pair ${pair[1]}` : stageGroupLabel(stage));
}
