import { describe, expect, it } from "bun:test";
import { chartTicks, valueTicks } from "./StatsChart";

describe("the numbers around the chart", () => {
  it("up the side: round, few, around everything", () => {
    expect(valueTicks(12_371, 25_540)).toEqual([10_000, 15_000, 20_000, 25_000, 30_000]);
    expect(valueTicks(1090, 1500)).toEqual([1000, 1100, 1200, 1300, 1400, 1500]);
    for (const [lo, hi] of [[0, 1], [14_000, 14_000], [48, 81], [300, 125_000], [0.4, 0.9]]) {
      const t = valueTicks(lo, hi);
      expect(t.length).toBeGreaterThan(1);
      expect(t.length).toBeLessThanOrEqual(9);
      expect(t[0]).toBeLessThanOrEqual(lo);
      expect(t.at(-1)!).toBeGreaterThanOrEqual(hi);
    }
  });
  it("along the bottom: from the first solve, a handful also of thousands", () => {
    expect(chartTicks(1000)).toEqual([1, 200, 400, 600, 800, 1000]);
    expect(chartTicks(3)).toEqual([1, 2, 3]);
    expect(chartTicks(5000).length).toBeLessThanOrEqual(9);
    expect(chartTicks(0)).toEqual([]);
  });
});
