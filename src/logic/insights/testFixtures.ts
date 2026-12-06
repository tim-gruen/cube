/**
 * The insight engine's ground truth for its tests: solves 1, 4 and 13 of a
 * real export (records), the facts of all 18 solves, and the expected
 * baselines / verdicts / timeline numbers — produced by the reference
 * engine in docs/solve-analysis/reference (solves 1, 2, 4, 7, 9, 13 and 16). Test-only.
 */

import { readFileSync } from "fs";
import { join } from "path";
import type { SolveRecord } from "../../types/solve";
import type { SolveFacts } from "./types";

const fixture = (name: string) => JSON.parse(readFileSync(join(import.meta.dir, "__fixtures__", name), "utf8"));

export type FixtureKey = "s1" | "s2" | "s4" | "s7" | "s9" | "s13" | "s16";
export const FIXTURE_KEYS: readonly FixtureKey[] = ["s1", "s2", "s4", "s7", "s9", "s13", "s16"];
export const solves = fixture("solves.json") as Record<FixtureKey, SolveRecord>;
/** All 18 solves, oldest first. */
export const allFacts = fixture("facts.json") as SolveFacts[];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const expected = fixture("expected.json") as Record<FixtureKey, any>;

export const factsFor = (k: FixtureKey) => allFacts.find((f) => f.id === solves[k].id)!;

/** Judged against the solves before it, as the app would have. */
export const asRecorded = (k: FixtureKey) => ({ facts: factsFor(k), earlier: allFacts });
/** Judged against all the others, with no streaks. */
export function asLatest(k: FixtureKey) {
  const f = factsFor(k);
  return { facts: { ...f, endedAt: Number.MAX_SAFE_INTEGER }, earlier: allFacts.filter((x) => x.id !== f.id).map((x) => ({ ...x, endedAt: 0 })) };
}
