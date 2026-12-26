import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import type { SolveRecord } from "../../types/solve";
import { computeFacts } from "./facts";
import { f2lFlow, gapBefore, heldAt } from "./f2lFlow";

const solves = JSON.parse(readFileSync(join(import.meta.dir, "__fixtures__", "solves.json"), "utf8")) as Record<string, SolveRecord>;

describe("f2lFlow", () => {
  for (const [name, rec] of Object.entries(solves)) {
    if (rec.method !== "CFOP") continue;
    const f = computeFacts(rec)!;
    const flow = f2lFlow(rec, f);
    it(`${name}: a slot for every pair, each once, and gaps that match the moves`, () => {
      const slots = flow.map((p) => p.slot).filter(Boolean);
      expect(new Set(slots).size).toBe(slots.length);
      for (const p of flow) {
        const u = f.units.find((x) => x.id === p.unit)!;
        expect(p.gapMs).toBe(gapBefore(u));
        expect(p.gapMs).toBeLessThanOrEqual(u.gapMs);
        expect(p.causes.some((c) => c.kind === "back")).toBe(false); // no rotations recorded: nobody knows what was at the back
        if (p.stop) expect(p.stop.ms).toBeGreaterThan(300);
      }
    });
  }

  it("only the fourth pair is the last one", () => {
    for (const rec of Object.values(solves)) for (const p of f2lFlow(rec, computeFacts(rec)!)) if (p.causes.some((c) => c.kind === "last")) expect(p.unit).toBe("f2l-4");
  });

  it("nothing for a solve that is not CFOP", () => {
    const rec = { ...Object.values(solves)[0], method: "Roux" as const };
    expect(f2lFlow(rec, computeFacts(Object.values(solves)[0])!)).toEqual([]);
  });
});

describe("heldAt", () => {
  it("is null without recorded rotations", () => expect(heldAt({}, 0)).toBeNull());

  it("follows the start grip and each rotation up to the move", () => {
    const rec = { startRotation: "x2", rotations: [{ after: 5, t: 1000, move: "y" }] };
    // yellow on top, and after a y the face that was on the right is in front
    const a = heldAt(rec, 4)!;
    const b = heldAt(rec, 5)!;
    expect(a.face.U).toBe("D");
    expect(b.face.U).toBe("D");
    expect(b.face.F).toBe(a.face.R);
  });

  it("a piece in a slot is at the back in exactly two of the four ways to hold the cube, once left and once right", () => {
    let seen = 0;
    for (const rec of Object.values(solves).filter((r) => r.method === "CFOP")) {
      const f = computeFacts(rec)!;
      const holds = ["x2", "x2 y", "x2 y2", "x2 y'"].map((y) => f2lFlow({ ...rec, startRotation: y, rotations: [] }, f));
      f2lFlow(rec, f).forEach((p, i) => {
        const stuck = p.causes.find((c) => c.kind === "stuck");
        if (!stuck || stuck.piece === "both") return;
        seen++;
        const where = holds.flatMap((h) => h[i].causes.flatMap((c) => (c.kind === "back" ? [c.where] : [])));
        expect(where.sort()).toEqual(["back left", "back right"]);
      });
    }
    expect(seen).toBeGreaterThan(0);
  });
});
