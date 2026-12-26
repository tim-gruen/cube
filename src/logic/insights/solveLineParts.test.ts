import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import type { SolveRecord } from "../../types/solve";
import { computeFacts } from "./facts";
import { lineScale, solveLineParts } from "./solveLineParts";
import { takeawayOf } from "./takeaway";

const solves = JSON.parse(readFileSync(join(import.meta.dir, "__fixtures__", "solves.json"), "utf8")) as Record<string, SolveRecord>;
const shades = (g: string) => [g, `${g}*`] as const;

describe("solveLineParts", () => {
  it("covers the solve once, without overlaps, and leaves waits empty", () => {
    for (const rec of Object.values(solves)) {
      const parts = solveLineParts(rec, computeFacts(rec)!, shades);
      parts.forEach((p, i) => {
        expect(p.to).toBeGreaterThanOrEqual(p.from);
        if (i) expect(p.from).toBe(parts[i - 1].to);
      });
      expect(parts.at(-1)!.to).toBe(rec.moves.at(-1)!.relativeMs);
      expect(parts.filter((p) => !p.colour).every((p) => p.to - p.from > 200)).toBe(true);
    }
  });

  it("labels only the gap the takeaway is about, and not on top of the goal's label", () => {
    const rec = solves.s2;
    const f = computeFacts(rec)!;
    const span = takeawayOf({ rec, facts: f, baselines: null, level: 12 })!.span!;
    expect(solveLineParts(rec, f, shades, span).flatMap((p) => p.label ?? [])).toEqual(["1.5 s"]);
    expect(solveLineParts(rec, f, shades, span, { goalMs: span.toMs, scaleMs: 16000 }).some((p) => p.label)).toBe(false);
  });

  it("neighbouring pairs differ in shade", () => {
    const parts = solveLineParts(solves.s2, computeFacts(solves.s2)!, shades);
    expect(parts.some((p) => p.colour === "f2l") && parts.some((p) => p.colour === "f2l*")).toBe(true);
  });

  it("the scale is the level's until a solve is longer", () => {
    expect(lineScale(12000, 14000)).toBeCloseTo(16200);
    expect(lineScale(12000, 30000)).toBeCloseTo(31200);
  });
});
