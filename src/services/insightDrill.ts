/**
 * The "Train" button of a verdict item: its DrillTarget turned into a call
 * that opens an existing trainer (Steps — this solve's cross, F2L from this
 * cross, OLL / PLL recognition of this case) or Drill Algorithms (the case's
 * algorithms), through trainerNav / drillNav as they are.
 *
 * Null when the state or the case cannot be found. The caller closes the
 * analysis first, and never offers it for a shared (read-only) solve.
 */

import type { SolveRecord } from "../types/solve";
import type { StageBoundary } from "../logic/stageDetection/types";
import type { DrillTarget, SolverFacts } from "../logic/insights/types";
import { type CaseKind, caseLocation, caseTitle, crossCaseOf, stageStartOf } from "../logic/solveCases";
import { drillCase } from "../logic/caseStats";
import { openTrainer } from "./trainerNav";
import { openDrill } from "./drillNav";

export interface ResolvedDrill {
  label: string;
  run: () => void;
  disabled?: boolean;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function resolveDrill(target: DrillTarget, record: SolveRecord, boundaries: readonly StageBoundary[], solverFacts: SolverFacts | null): ResolvedDrill | null {
  try {
    if (target.type === "drill") {
      const kind = target.kind as CaseKind;
      if (!drillCase(kind, target.name)) return null;
      const { group, subgroup } = caseLocation(kind, kind === "af2l" ? target.subgroup : undefined);
      return { label: `Practise ${caseTitle({ kind, name: target.name })}`, run: () => openDrill({ group, subgroup, caseName: target.name }) };
    }
    if (target.trainer === "cross") {
      const c = crossCaseOf(record, boundaries);
      if (!c) return null;
      const optimal = solverFacts?.cross?.optimal;
      return {
        label: "Practise this cross",
        disabled: optimal === undefined,
        run: () => {
          if (optimal === undefined) return;
          openTrainer({ type: "cross", level: clamp(optimal, 1, 8), bottom: c.face, virtual: true, caseState: c.start });
        },
      };
    }
    if (target.trainer === "f2l") {
      if (target.slots?.length) {
        // the pair choice: the pairs still open, from where that pair started
        const s = stageStartOf(record, target.stage, boundaries);
        if (!s) return null;
        const slots = [...target.slots];
        return {
          label: slots.length === 4 ? "Practise F2L from this cross" : "Practise F2L from here",
          run: () => openTrainer({ type: "f2l", variant: "free", slots, bottom: s.face, virtual: false, caseState: s.start }),
        };
      }
      if (target.slot) {
        // a pair mistake: that pair, from the state it started in
        const s = stageStartOf(record, target.stage, boundaries);
        if (!s) return null;
        const slot = target.slot;
        return {
          label: `Practise pair ${slot} from here`,
          run: () => openTrainer({ type: "f2l", variant: "free", slots: [slot], bottom: s.face, virtual: false, caseState: s.start }),
        };
      }
      const s = stageStartOf(record, "f2l-1", boundaries);
      if (!s) return null;
      return {
        label: target.redo ? "Do this F2L again" : "Practise F2L from this cross",
        run: () => openTrainer({ type: "f2l", variant: "free", slots: ["FR", "FL", "BR", "BL"], bottom: s.face, virtual: false, caseState: s.start }),
      };
    }
    const s = stageStartOf(record, target.stage, boundaries);
    if (!s || !target.caseName) return null;
    const trainer = target.trainer;
    const caseName = target.caseName;
    return {
      label: `Practise recognising ${caseTitle({ kind: trainer, name: caseName })}`,
      run: () => openTrainer({ type: trainer, caseName, bottom: s.face, virtual: true, caseState: s.start }),
    };
  } catch {
    return null;
  }
}
