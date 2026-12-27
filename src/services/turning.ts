/**
 * Which turns are slow for the user (logic/turnSpeed), for the Coach page, the
 * plan and the drill. In React: `useTurning()`.
 *
 *   openTurning()      reads while a page wants it, in slices; returns its end
 *   turningSnapshot()  { ready, report }: ready only when all of it is read,
 *                      so what is said does not change a moment later
 *   turningReport()    the report, or null
 *
 * It is about hundreds of solves, so the last answer holds until RENEW solves
 * or tries have come, and is there at once the next time (`nact_turning`: a
 * cache, not in backups). Solves without recorded rotations say something too:
 * where a last layer was done with one of the app's algorithms, that tells how
 * the cube was held.
 */

import { useEffect, useSyncExternalStore } from "react";
import type { Face } from "@wodzik/cubecore/core";
import { currentBoundaries } from "../hooks/useSolveInsights";
import { getDefaultVariant } from "../logic/algGroupConfig";
import { caseInfo } from "../logic/coach/cases";
import { solveCases, stageStartOf, warmMatchers } from "../logic/solveCases";
import { type KnownHold, type TurnRuns, type TurnSpeed, analysis, readAttempt, readSolve } from "../logic/turnSpeed";
import { type Around, type OwnAlgorithm, algorithmWith, heldAs } from "../logic/turning/algorithms";
import type { SolveRecord } from "../types/solve";
import { loadAlgGroup } from "./algorithmStore";
import { coachSolves } from "./coachData";
import { algsFingerprint } from "./insightStore";
import { heldSolve, loadSolveTracks } from "./solveTracks";
import { getTrainerAttempts } from "./trainerStore";

const KEY = "nact_turning";
/** Bump when logic/turnSpeed says something else about the same solves. */
const VERSION = 3;
const SOLVES = 500;
const ATTEMPTS = 500;
/** New solves and tries after which it is worked out again. */
const RENEW = 20;
const SLICE_MS = 12;

interface Kept {
  v: number;
  algs: string;
  /** The newest record it knows, and how many there were. */
  newest: number;
  count: number;
  report: TurnSpeed;
}
export interface TurningSnapshot {
  ready: boolean;
  report: TurnSpeed | null;
}
let snapshot: TurningSnapshot = { ready: false, report: null };
let kept: Kept | null = null;
const runs = new Map<string, TurnRuns | null>();
let runsOf = "";
let users = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let work: Generator<void, void> | null = null;
const listeners = new Set<() => void>();

const show = (next: TurningSnapshot) => {
  snapshot = next;
  for (const l of [...listeners]) l();
};
export const turningSnapshot = (): TurningSnapshot => snapshot;
export const turningReport = (): TurnSpeed | null => snapshot.report;
export function onTurning(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The last layers of a solve that were done with an algorithm of the app. */
export function knownHolds(record: SolveRecord): KnownHold[] {
  const bs = currentBoundaries(record);
  const cases = solveCases(record, "CFOP", bs);
  return (["oll", "pll"] as const).flatMap((kind) => {
    const done = cases[kind]?.done;
    const before = bs.find((b) => b.stage === (kind === "oll" ? "f2l-4" : "oll"))?.moveIndex;
    const end = bs.find((b) => b.stage === kind)?.moveIndex;
    const down = stageStartOf(record, kind, bs)?.face as Face | undefined;
    if (!done || before === undefined || end === undefined || !down) return [];
    const from = before + 1 + done.setup;
    const held = heldAs(done.alg, record.moves.slice(from, end + 1).map((m) => m.move), down);
    return held ? [{ from: from + held.at, to: end, frame: held.frame }] : [];
  });
}

const attempts = () =>
  getTrainerAttempts()
    .filter((a) => a.startRotation !== undefined && ["oll", "pll", "last-turn", "ll-alike"].includes(a.type))
    .slice(-ATTEMPTS);

function* reading(): Generator<void, void> {
  const solves = coachSolves().slice(0, SOLVES);
  const tries = attempts();
  const algs = algsFingerprint();
  const newest = Math.max(0, solves[0]?.endedAt ?? 0, tries.at(-1)?.endedAt ?? 0);
  const count = solves.length + tries.length;
  if (!kept) {
    try {
      kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null;
    } catch {
      kept = null;
    }
    if (kept && (kept.v !== VERSION || !Array.isArray(kept.report?.slow))) kept = null;
  }
  if (kept && kept.algs === algs && kept.count <= count && newest >= kept.newest) {
    const { newest: known } = kept;
    if ([...solves, ...tries].filter((r) => r.endedAt > known).length < RENEW) return show({ ready: true, report: kept.report });
  }
  if (runsOf !== algs) runs.clear();
  runsOf = algs;
  let warm = false;
  const read: TurnRuns[] = [];
  for (const [id, get] of [
    // (how it was held is read one by one, it takes some milliseconds each)
    ...solves.map((s) => [s.id, () => ((s) => (s.startRotation === undefined ? readSolve(s, knownHolds(s)) : readSolve(s)))(heldSolve(s))] as const),
    ...tries.map((a) => [a.id, () => readAttempt(a)] as const),
  ]) {
    if (!runs.has(id)) {
      if (!warm && solves.length) yield* warmMatchers();
      warm = true;
      try {
        runs.set(id, get());
      } catch {
        runs.set(id, null);
      }
      yield;
    }
    const r = runs.get(id);
    if (r) read.push(r);
  }
  const report = yield* analysis(read, count);
  kept = { v: VERSION, algs, newest, count, report };
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // full: worked out again next time
  }
  show({ ready: true, report });
}

function slice(): void {
  if (!users || !work) return;
  const until = performance.now() + SLICE_MS;
  try {
    while (performance.now() < until)
      if (work.next().done) {
        work = null;
        return;
      }
  } catch (error) {
    // nobody waits for ever for this
    console.error("Turning could not be read", error);
    work = null;
    return show({ ready: true, report: null });
  }
  timer = setTimeout(slice, 4);
}
export function openTurning(): () => void {
  if (!users++) {
    // how a solve was held is read from its track
    void loadSolveTracks().then(() => {
      if (!users || work) return;
      work = reading();
      timer = setTimeout(slice, 0);
    });
  }
  let open = true;
  return () => {
    if (!open) return;
    open = false;
    if (--users) return;
    clearTimeout(timer);
    work = null;
  };
}
export function useTurning(): TurningSnapshot {
  useEffect(() => openTurning(), []);
  return useSyncExternalStore(onTurning, turningSnapshot);
}

/** An algorithm of the user's with these turns in it. */
export function algorithmFor(sequence: readonly string[]): Around | null {
  const own = (["oll", "pll"] as const).flatMap((kind) =>
    loadAlgGroup(kind).flatMap((c): OwnAlgorithm[] => {
      const v = getDefaultVariant(c);
      return v ? [{ kind, name: c.name, alg: v.alg, known: v.times.length > 0, chance: caseInfo(kind, c.name)?.chance ?? 0 }] : [];
    })
  );
  return algorithmWith(sequence, own);
}
