/** A solve's stages with their times, for the row under its line. Pure. */

import { isSkip } from "./baselines";
import type { UnitFacts } from "./types";

export interface Stage {
  group: string;
  ms: number;
  /** Its first unit. */
  unit: string;
  skip: boolean;
}

export function stagesOf(units: readonly UnitFacts[]): Stage[] {
  const out: Stage[] = [];
  for (const u of units) {
    const last = out.at(-1);
    if (last?.group === u.group) last.ms += u.totalMs;
    else out.push({ group: u.group, ms: u.totalMs, unit: u.id, skip: u.group !== "f2l" && isSkip(u) });
  }
  return out;
}
