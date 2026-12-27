/**
 * The F2L cases that come back over the days (logic/f2lDrills/schedule), read
 * from the tries saved and the patterns. A lesson after an F2L and a case
 * asked in the cases drill are both saved here, as trainer attempts like any
 * other: nothing new to keep, to back up or to merge.
 */

import { encodeState } from "@wodzik/cubecore/core";
import type { Frame } from "@wodzik/cubecore/core";
import type { Outcome } from "../logic/f2lDrills/run";
import type { GoodWay } from "../logic/f2lDrills/read";
import { type CaseItem, type Schedule, schedule } from "../logic/f2lDrills/schedule";
import type { TrainerAttempt } from "../types/trainer";
import { activeCubeId } from "./cubeRegistry";
import { f2lReport } from "./f2lPatterns";
import { getTrainerAttempts, saveTrainerAttempt } from "./trainerStore";

/** As far as the patterns are read; without them, by the tries alone. */
export const f2lSchedule = (now = Date.now()): Schedule => schedule(getTrainerAttempts().filter((a) => a.type === "f2l-case"), f2lReport()?.weak ?? [], now);

/** `retry`: shown before, or a second time: it says that the case was worked on, not how well it goes. */
export function saveCaseTry(item: CaseItem, frame: Frame, way: GoodWay, o: Outcome | null, retry: boolean): void {
  const moves = o?.moves ?? [];
  const from = moves[0]?.t ?? 0;
  const attempt: TrainerAttempt = {
    id: crypto.randomUUID(),
    endedAt: Date.now(),
    type: "f2l-case",
    face: frame.face.D as TrainerAttempt["face"],
    slots: [item.slot],
    caseName: item.caseId,
    targetLength: 0,
    scramble: "",
    timeMs: moves.length ? moves[moves.length - 1].t - from : 0,
    moves: moves.map((m) => ({ move: m.move, timestamp: m.t, relativeMs: m.t - from, phase: "active" as const })),
    moveCount: o?.turns ?? 0,
    optimalLength: way.tokens.length,
    overhead: o ? Math.max(0, o.turns - way.tokens.length) : 0,
    caseState: (o && encodeState(o.from)) ?? undefined,
    frameId: frame.id,
    passed: o?.how === "right" && !o.shown,
    hintUsed: o?.how === "lost" || undefined,
    retry: retry || undefined,
    isDNF: o?.how === "lost",
    cube: activeCubeId(),
  };
  saveTrainerAttempt(attempt);
}
