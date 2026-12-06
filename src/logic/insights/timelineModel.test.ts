import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { buildBaselines } from "./baselines";
import { buildVerdict } from "./verdict";
import { axis, buildTimeline, ghostTicks, stageTones } from "./timelineModel";
import { FIXTURE_KEYS, type FixtureKey, asLatest, asRecorded, expected, factsFor, solves } from "./testFixtures";
import type { SolveFacts } from "./types";

const GROUPS = ["cross", "f2l", "oll", "pll"];
function scenario(k: FixtureKey, which: "asRecorded" | "asLatest") {
  const { facts, earlier } = which === "asRecorded" ? asRecorded(k) : asLatest(k);
  const b = buildBaselines(facts.population, earlier.filter((e: SolveFacts) => e.endedAt < facts.endedAt));
  const v = buildVerdict({ rec: solves[k], facts, earlier });
  return { facts, b, v, model: buildTimeline(solves[k], facts, b, v, "usual") };
}

describe("timeline numbers — fixtures", () => {
  for (const k of FIXTURE_KEYS)
    for (const which of ["asRecorded", "asLatest"] as const)
      it(`${k} ${which}: tones, axis, ghost ticks`, () => {
        const { facts, b } = scenario(k, which);
        expect(stageTones(facts, b)).toEqual(expected[k][which].tones);
        expect(axis(facts, b)).toEqual(expected[k][which].axis);
        expect(ghostTicks(b, GROUPS)).toEqual(expected[k][which].ghost);
      });
});

describe("buildTimeline", () => {
  it("solve 13 as recorded", () => {
    const { model } = scenario("s13", "asRecorded");
    expect(model.maxMs).toBe(18875);
    expect(model.fold).toBeNull();
    expect(model.usualMs).toBe(15100);
    expect(model.ghost.map((g) => g.ms)).toEqual([1583, 9900, 12146, 15100]);
    expect(model.ghost.at(-1)!.x).toBeCloseTo(15100 / 18875, 6);
    expect(model.groups.map((g) => [g.id, g.tone, g.deltaMs])).toEqual([
      ["cross", "fast", -492],
      ["f2l", "neutral", 471],
      ["oll", "fast", -383],
      ["pll", "neutral", 392],
    ]);
    expect(model.pins).toEqual([
      { n: 1, itemId: "f2l_between", x: 2822 / 18875 },
      { n: 2, itemId: "mistake:undo", x: 3938 / 18875 },
    ]);
    const pairLooks = model.blocks.filter((b) => b.itemId === "f2l_between");
    expect(pairLooks.map((b) => b.unit)).toEqual(["f2l-1", "f2l-2", "f2l-3", "f2l-4"]);
    expect(pairLooks.every((b) => b.kind === "wait")).toBe(true);
    expect(model.blocks.filter((b) => b.itemId === "mistake:undo").every((b) => b.kind === "mistake")).toBe(true);
  });

  it("solve 1 as the latest: the broken PLL is folded", () => {
    const { model } = scenario("s1", "asLatest");
    expect(model.maxMs).toBe(18314);
    expect(model.fold).toEqual({ unit: "pll", realMs: 20745, shownMs: 7721 });
    expect(model.groups.find((g) => g.id === "pll")!.tone).toBe("broken");
    expect(model.blocks.at(-1)!.x1).toBeCloseTo(1, 9);
  });

  it("solve 1 in the modal (fit): no fold, the axis is the solve", () => {
    const { facts, b, v } = scenario("s1", "asLatest");
    const model = buildTimeline(solves.s1, facts, b, v, "fit");
    expect(model.maxMs).toBe(31338);
    expect(model.fold).toBeNull();
  });

  it("solve 4 as recorded (no baseline): the axis is the solve, no ghost, no deltas", () => {
    const { model } = scenario("s4", "asRecorded");
    expect(model.maxMs).toBe(solves.s4.timeMs);
    expect(model.ghost).toEqual([]);
    expect(model.usualMs).toBeNull();
    expect(model.groups.every((g) => g.tone === "neutral" && g.deltaMs === null)).toBe(true);
  });

  it("blocks are in order, within 0 … 1, and add up to each group's total", () => {
    for (const k of FIXTURE_KEYS)
      for (const which of ["asRecorded", "asLatest"] as const) {
        const { model, facts } = scenario(k, which);
        let last = 0;
        for (const blk of model.blocks) {
          expect(blk.x0).toBeGreaterThanOrEqual(last - 1e-9);
          expect(blk.x1).toBeGreaterThanOrEqual(blk.x0);
          expect(blk.x1).toBeLessThanOrEqual(1);
          last = blk.x1;
        }
        for (const g of model.groups) {
          const sum = model.blocks.filter((b) => b.group === g.id).reduce((a, b) => a + b.toMs - b.fromMs, 0);
          expect(sum).toBe(facts.units.filter((u) => u.group === g.id).reduce((a, u) => a + u.totalMs, 0));
        }
      }
  });

  it("an undo over several moves: every gap after its first move is drawn as the mistake, as the facts count it (A5)", () => {
    const rec = solves.s13;
    const t = rec.moves.map((m) => m.relativeMs);
    const base = factsFor("s13");
    // pair 2's moves 16 … 19 taken as one undo (the facts would count gaps 17 … 19 as mistake time)
    const undo = { kind: "undo" as const, unit: "f2l-2", fromMove: 16, toMove: 19, fromMs: t[16] - 100, toMs: t[19], ms: t[19] - t[16] + 100 };
    const model = buildTimeline(rec, { ...base, mistakes: [undo] }, null, null, "fit");
    const mistakeAt = (ms: number) => model.blocks.some((b) => b.kind === "mistake" && b.fromMs <= ms && b.toMs >= ms);
    for (let i = 17; i <= 19; i++) {
      expect(mistakeAt(t[i - 1] + 1)).toBe(true);
      expect(mistakeAt(t[i] - 1)).toBe(true);
    }
    // the first move: its turn only
    expect(mistakeAt(t[16] - 1)).toBe(true);
    expect(model.blocks.some((b) => b.kind !== "mistake" && b.fromMs < t[19] && b.toMs > t[16])).toBe(false);
  });
});
