import { describe, expect, test } from "bun:test";
import { rng } from "../../testing/syntheticHistory";
import type { CoachRow } from "../coach/types";
import { type Check, checkText, drillCheck } from "./check";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 27);
const BEGAN = NOW - 28 * DAY;
/** Solves of a solver whose F2L waits and turns this long on average, ms; the spread of a real 15 s solver. */
function rows(seed: number, before: [number, number], since: [number, number], n = 150): CoachRow[] {
  const r = rng(seed);
  return Array.from({ length: 2 * n }, (_, i) => {
    const old = i < n;
    const [wait, turn] = old ? before : since;
    const at = old ? BEGAN - (i + 1) * (30 * DAY / n) : BEGAN + (i - n + 1) * (27 * DAY / n);
    return { id: String(i), at, parts: { f2l_wait: Math.max(0, wait + r.normal() * 700), f2l_turn: turn + r.normal() * 600 }, wrongIn: { f2l: 0 } } as unknown as CoachRow;
  });
}
const verdicts = (before: [number, number], since: [number, number]) => {
  const out: Record<Check["verdict"], number> = { faster: 0, waits: 0, slower: 0, none: 0 };
  for (let s = 1; s <= 200; s++) out[drillCheck(rows(s, before, since), BEGAN, NOW)!.verdict]++;
  return out;
};

describe("the drill against the solves", () => {
  test("fewer pauses at the same speed: faster", () => {
    expect(verdicts([2200, 4700], [1500, 4700]).faster).toBeGreaterThan(180);
  });
  test("fewer pauses bought with slower turning are never called a win", () => {
    const even = verdicts([2200, 4700], [1500, 5400]);
    expect(even.waits).toBeGreaterThan(170);
    expect(even.faster).toBeLessThan(10);
    expect(verdicts([2200, 4700], [1500, 6000]).slower).toBeGreaterThan(180);
  });
  test("nothing changed: said so", () => {
    expect(verdicts([2200, 4700], [2200, 4700]).none).toBeGreaterThan(175);
  });
  test("too early, or too few solves: nothing at all", () => {
    const all = rows(1, [2200, 4700], [1500, 4700]);
    expect(drillCheck(all, NOW - 5 * DAY, NOW)).toBeNull();
    expect(drillCheck(all.slice(0, 160), BEGAN, NOW)).toBeNull();
    expect(checkText(drillCheck(all, BEGAN, NOW)!).line).toMatch(/^F2L 7\.\d.s before, 6\.\d.s since\. Waiting/);
  });
});
