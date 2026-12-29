/**
 * What is known of which last-layer cases the user mixes up or is slow to see
 * (logic/algDrill/alikes): from the coach's rows of the solves, and from the
 * tries of the two exercises that ask which case it is.
 */

import type { AlikeData, LastLayer } from "../logic/algDrill/alikes";
import type { CoachRow } from "../logic/coach/types";
import type { TrainerAttempt } from "../types/trainer";

/** A look is a case's only from this many on. */
const LOOKS = 3;
/** How far back a mix-up still says something, in tries and solves. */
const RECENT = 300;
/** Longer than this was something else than looking. */
const AWAY_MS = 15_000;

const median = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];

/** `rows` newest first (coachSnapshot `cases`), `attempts` oldest first (getTrainerAttempts). */
export function alikeData(kind: LastLayer, rows: readonly CoachRow[], attempts: readonly TrainerAttempt[]): AlikeData {
  const recent = rows.slice(0, RECENT);
  const tries = attempts.filter((a) => (a.type === "ll-alike" || a.type === "ll-see") && a.slot === kind).slice(-RECENT);
  const mixedUp = [
    ...recent.flatMap((r) => r.slips.flatMap((s) => (s.stage === kind && s.case && s.did ? [{ was: s.case, did: s.did }] : []))),
    ...tries.flatMap((a) => (a.did && a.caseName && !a.retry ? [{ was: a.caseName, did: a.did }] : [])),
  ];
  const looks = new Map<string, number[]>();
  for (const r of recent) {
    const ll = r[kind];
    if (ll.case && ll.ok) looks.set(ll.case, [...(looks.get(ll.case) ?? []), ll.look]);
  }
  return { mixedUp, looks: new Map([...looks].filter(([, xs]) => xs.length >= LOOKS).map(([name, xs]) => [name, median(xs)])) };
}

export interface AlikeCaseResult {
  name: string;
  tries: number;
  right: number;
  /** The usual look, ms. */
  look: number | null;
}

/** How each case of a set goes in the exercise, over its last `last` tries. */
export function alikeResults(kind: LastLayer, names: readonly string[], attempts: readonly TrainerAttempt[], last = 10): AlikeCaseResult[] {
  return names.map((name) => {
    const mine = attempts.filter((a) => a.type === "ll-alike" && a.slot === kind && a.caseName === name && !a.retry).slice(-last);
    const looks = mine.flatMap((a) => (a.recognitionMs !== undefined && a.recognitionMs < AWAY_MS ? [a.recognitionMs] : []));
    return { name, tries: mine.length, right: mine.filter((a) => a.passed).length, look: looks.length ? median(looks) : null };
  });
}
