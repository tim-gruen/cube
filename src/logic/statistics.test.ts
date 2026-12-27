import { describe, it, expect } from "bun:test";
import { ao5, ao50, ao100, averagesOf, attemptsForSource, computeVariantStatsForSource, trimOf, wcaAverage } from "./statistics";
import type { AlgorithmAttempt } from "../types/algorithm";

describe("averagesOf", () => {
  it("is the average after each time, over the last n only", () => {
    const times = Array.from({ length: 130 }, (_, i) => 10_000 + ((i * 7919) % 5000));
    times[60] = Infinity;
    for (const n of [5, 12, 100]) expect(averagesOf(times, n)).toEqual(times.map((_, i) => wcaAverage(times.slice(0, i + 1), n) ?? undefined));
  });

  it("does not take longer and longer with a long history", () => {
    const times = Array.from({ length: 20_000 }, (_, i) => i);
    const t0 = performance.now();
    averagesOf(times, 5);
    expect(performance.now() - t0).toBeLessThan(500); // a copy of all the times before, for each, took seconds
  });
});

describe("attemptsForSource / computeVariantStatsForSource", () => {
  it("keeps Training and Attack attempts of the same variant separate", () => {
    const attempts: AlgorithmAttempt[] = [
      { time: 5, hadErrors: false, source: "training" },
      { time: 3, hadErrors: false, source: "attack" },
      { time: 4, hadErrors: false, source: "training" },
      { time: 2, hadErrors: false, source: "attack" },
    ];

    const training = computeVariantStatsForSource(attempts, "training");
    expect(training.count).toBe(2);
    expect(training.bestTime).toBe(4);
    expect(training.mean).toBe(4.5);

    const attack = computeVariantStatsForSource(attempts, "attack");
    expect(attack.count).toBe(2);
    expect(attack.bestTime).toBe(2);
    expect(attack.mean).toBe(2.5);
  });

  it("treats attempts recorded before `source` existed as training", () => {
    const attempts: AlgorithmAttempt[] = [{ time: 9, hadErrors: false }];
    expect(attemptsForSource(attempts, "training")).toHaveLength(1);
    expect(attemptsForSource(attempts, "attack")).toHaveLength(0);
  });

  it("a case never attempted in a given mode has count 0 and all-null stats", () => {
    const attempts: AlgorithmAttempt[] = [{ time: 5, hadErrors: false, source: "training" }];
    const attack = computeVariantStatsForSource(attempts, "attack");
    expect(attack.count).toBe(0);
    expect(attack.bestTime).toBeNull();
    expect(attack.mean).toBeNull();
    expect(attack.ao5).toBeNull();
  });
});

describe("averages", () => {
  it("leaves out 5 % at each end, rounded up", () => {
    expect([5, 12, 50, 100].map(trimOf)).toEqual([1, 1, 3, 5]);
  });

  it("ao5 drops the best and the worst of the last five", () => {
    expect(ao5([99, 10, 11, 12, 13, 50])).toBe(12);
    expect(ao5([10, 11, 12, 13])).toBeNull();
  });

  it("ao50 and ao100 are not pulled by three and five outliers", () => {
    expect(ao50([...Array(47).fill(10), 90, 90, 90])).toBe(10);
    expect(ao50([...Array(46).fill(10), 90, 90, 90, 90])!).toBeGreaterThan(10);
    expect(ao100([...Array(95).fill(10), ...Array(5).fill(90)])).toBe(10);
  });

  it("one DNF is the worst time; two in five make the average a DNF", () => {
    expect(ao5([10, 11, Infinity, 12, 13])).toBe(12);
    expect(ao5([10, Infinity, Infinity, 12, 13])).toBe(Infinity);
    expect(wcaAverage([1, 2, Infinity], 3)).toBe(2);
  });
});
