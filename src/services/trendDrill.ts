/**
 * The "Train" button of a lever (insights/trends): its DrillTarget, on the
 * window solve trends.ts picked (the slowest cross, the F2L that waited
 * longest, the OLL / PLL case that cost the most), through the analysis's
 * own resolveDrill — the same trainers and drills, with labels that say
 * which solve ("a recent cross", not "this cross": no solve is open here).
 *
 * The cross trainer needs the cross's optimal length (its level): worked
 * out in the solver worker when the button is pressed, then the trainer
 * opens.
 *
 * Null: no target, the solve is gone, or its state cannot be found.
 */

import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import type { Lever } from "../logic/insights/trends";
import { SOLVER_FACTS_VERSION } from "../logic/insights/types";
import { crossCaseOf } from "../logic/solveCases";
import { frameForBottom } from "../logic/trainerCatalog";
import type { SolveRecord } from "../types/solve";
import { currentBoundaries } from "../hooks/useSolveInsights";
import { type ResolvedDrill, resolveDrill } from "./insightDrill";
import { cubecoreSolver } from "./cubecoreSolver";

export function resolveLeverDrill(lever: Lever, solves: readonly SolveRecord[]): ResolvedDrill | null {
  const d = lever.drill;
  if (!d) return null;
  const record = solves.find((s) => s.id === d.solveId);
  if (!record) return null;
  const boundaries = currentBoundaries(record);
  if (d.target.type === "trainer" && d.target.trainer === "cross") {
    const c = crossCaseOf(record, boundaries);
    if (!c) return null;
    return {
      label: "Practise a recent cross",
      run: () => {
        void cubecoreSolver()
          .stageDistance(CFOP_TRAINERS.cross(), c.start, { frame: frameForBottom(c.face) })
          .then((optimal) => {
            if (typeof optimal !== "number") return;
            resolveDrill(d.target, record, boundaries, { v: SOLVER_FACTS_VERSION, cross: { optimal } })?.run();
          })
          .catch(() => {});
      },
    };
  }
  const r = resolveDrill(d.target, record, boundaries, null);
  if (!r) return null;
  if (d.target.type === "trainer" && d.target.trainer === "f2l") return { ...r, label: "Practise F2L from a recent cross" };
  return r;
}
