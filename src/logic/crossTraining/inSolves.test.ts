import { describe, expect, test } from "bun:test";
import { rng } from "../../testing/syntheticHistory";
import type { CoachRow } from "../coach/types";
import { type AfterCross, MIN_TRIES, afterCross, afterCrossText, practisedSince } from "./inSolves";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 27);
const BEGAN = NOW - 28 * DAY;
/** Solves of a solver whose cross and wait after it take this long on average, ms; the spread of a real 15 s solver. */
function rows(seed: number, before: [number, number], since: [number, number], n = 150): CoachRow[] {
  const r = rng(seed);
  return Array.from({ length: 2 * n }, (_, i) => {
    const old = i < n;
    const [cross, wait] = old ? before : since;
    const at = old ? BEGAN - (i + 1) * ((30 * DAY) / n) : BEGAN + (i - n + 1) * ((27 * DAY) / n);
    return { id: String(i), at, parts: { cross: cross + r.normal() * 450 }, wrongIn: { cross: 0 }, pairs: [{ ok: i % 9 !== 0, look: Math.max(0, wait + r.normal() * 350), pause: 100, turn: 1200 + r.normal() * 300 }] } as unknown as CoachRow;
  });
}
const verdicts = (before: [number, number], since: [number, number]) => {
  const out: Record<AfterCross["verdict"], number> = { faster: 0, waits: 0, slower: 0, longer: 0, none: 0 };
  for (let s = 1; s <= 200; s++) out[afterCross(rows(s, before, since), BEGAN, NOW)!.verdict]++;
  return out;
};

describe("the exercises after the cross against the solves", () => {
  test("a shorter wait after a cross as fast as before: faster", () => {
    expect(verdicts([2000, 900], [2000, 500]).faster).toBeGreaterThan(180);
  });
  test("a wait bought with a slower cross is never called a win", () => {
    const even = verdicts([2000, 900], [2400, 500]);
    expect(even.waits).toBeGreaterThan(170);
    expect(even.faster).toBeLessThan(10);
    expect(verdicts([2000, 900], [2900, 500]).slower).toBeGreaterThan(180);
  });
  test("nothing changed: said so", () => {
    expect(verdicts([2000, 900], [2000, 900]).none).toBeGreaterThan(175);
  });
  test("too early, or too few solves: nothing at all", () => {
    const all = rows(1, [2000, 900], [2000, 500]);
    expect(afterCross(all, NOW - 5 * DAY, NOW)).toBeNull();
    expect(afterCross(all.slice(0, 160), BEGAN, NOW)).toBeNull();
    expect(afterCross(all.map((r) => ({ ...r, pairs: [] })), BEGAN, NOW)).toBeNull();
  });
  test("the words", () => {
    const line = (v: AfterCross["verdict"], shorter = true) => afterCrossText({ wait: { before: 900, since: 500, shorter }, both: { before: 4200, since: 3800 }, solves: { before: 90, since: 120 }, verdict: v }).line;
    expect(line("faster")).toBe("Since you practise this, you wait less after the cross in solves: 0.5\u00a0s, before 0.9\u00a0s. The cross and first pair together are faster as well: 3.8\u00a0s, before 4.2\u00a0s.");
    expect(line("faster", false)).toContain("No clear change in the wait");
    for (const v of ["faster", "waits", "slower", "longer", "none"] as const) expect(line(v)).not.toMatch(/because|thanks/i);
  });
});

describe("since when", () => {
  const tries = (from: number, n: number, type = "cross-corner") => Array.from({ length: n }, (_, i) => ({ type: type as "cross-corner", endedAt: from + i * 60_000 }));
  test("the first try of the weeks it is practised in", () => {
    expect(practisedSince([...tries(BEGAN, 20), ...tries(NOW - 5 * DAY, 20, "cross-pair")], NOW)).toBe(BEGAN);
    // Some tries long ago, then nothing for weeks: begun anew.
    expect(practisedSince([...tries(NOW - 200 * DAY, 5), ...tries(BEGAN, MIN_TRIES)], NOW)).toBe(BEGAN);
  });
  test("hardly, only just, no longer, or something else: nothing", () => {
    expect(practisedSince(tries(BEGAN, MIN_TRIES - 1), NOW)).toBeNull();
    expect(practisedSince(tries(NOW - 5 * DAY, 90), NOW)).toBeNull();
    expect(practisedSince(tries(NOW - 60 * DAY, 90), NOW)).toBeNull();
    expect(practisedSince(tries(BEGAN, 90, "cross"), NOW)).toBeNull();
    expect(practisedSince([], NOW)).toBeNull();
  });
});
