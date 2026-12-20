import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { applyMoves, parseAlg, reframe } from "@wodzik/cubecore/core";
import { stageSolver } from "@wodzik/cubecore/solve";
import { computePairEfficiency, finishPair, pairJobs, type PairEfficiency } from "./pairEfficiency";
import { factsFor, solves } from "./testFixtures";

const eff = (k: "s1" | "s4" | "s13") => computePairEfficiency(solves[k], factsFor(k));
const brief = (p: PairEfficiency) => [p.unit, p.slot, p.caseId, p.movesUsed, p.optimal, p.stdAlgMoves, p.excess, p.flag];

describe("computePairEfficiency", () => {
  // Checked by hand against the earlier manual analysis of solve 13 (its F2L
  // deep dive: chosen slots FL, BL, FR, BR; optimal 5, 5, 7, 7 — FL "D F' U2 F D'",
  // FR "U R2 B' R' B U2 R'", BR "U2 B L U2 L' U B'"; used 7, 9, 8, 8; cases
  // F2L 34, AF2L 11 (a piece stuck in another slot: no std alg), F2L 30, F2L 27).
  it("solve 13: slots, optimal, cases and algorithms in held letters", () => {
    const r = eff("s13");
    expect(r.map(brief)).toEqual([
      ["f2l-1", "FL", "F2L 34", 7, 5, 7, 0, false],
      ["f2l-2", "BL", null, 9, 5, null, 4, false],
      ["f2l-3", "FR", "F2L 30", 8, 7, 8, 0, false],
      ["f2l-4", "BR", "F2L 27", 8, 7, 8, 0, false],
    ]);
    expect(r[0].optimalAlg).toBe("D F' U2 F D'");
    expect(r[2].optimalAlg).toBe("U R2 B' R' B U2 R'");
    expect(r[3].optimalAlg).toBe("U2 B L U2 L' U B'");
    // pre-AUF U' merged into the algorithm's leading U (U L' U L U2 L' U L)
    expect(r[0].stdAlg).toBe("L' U L U2 L' U L");
    expect(r[2].stdAlg).toBe("U' R U R' U' R U R'");
    expect(r[3].stdAlg).toBe("U' R' U2 R' F R F' R");
  });

  it("solve 1: a stuck pair 6 over optimal is flagged", () => {
    expect(eff("s1").map(brief)).toEqual([
      ["f2l-1", "BR", "F2L 14", 7, 6, 8, -1, false],
      ["f2l-2", "BL", null, 11, 5, null, 6, true],
      ["f2l-3", "FL", null, 8, 6, null, 2, false],
      ["f2l-4", "FR", "F2L 2", 4, 4, 5, -1, false],
    ]);
    // rotations and wide turns resolved to face turns: "U' y U' R U' R' U R U R' y'"
    expect(eff("s1")[0].stdAlg).toBe("U2 B U' B' U B U B'");
  });

  it("solve 4", () => {
    expect(eff("s4").map(brief)).toEqual([
      ["f2l-1", "FR", "F2L 22", 7, 5, 8, -1, false],
      ["f2l-2", "FL", "F2L 33", 8, 5, 7, 1, false],
      ["f2l-3", "BR", null, 6, 5, null, 1, false],
      ["f2l-4", "BL", "F2L 19", 7, 6, 7, 0, false],
    ]);
  });

  it("the optimal and the standard algorithm, in held letters, solve the pair from where it started", () => {
    for (const k of ["s1", "s4", "s13"] as const) {
      const jobs = pairJobs(solves[k], factsFor(k));
      const r = eff(k);
      expect(jobs.length).toBe(r.length);
      jobs.forEach((j, i) => {
        const held = reframe(j.state, j.frame); // held letters act on the reframed state
        const solver = stageSolver(j.stage);
        expect(solver.distance(held)).toBe(r[i].optimal);
        expect(solver.distance(applyMoves(held, r[i].optimalAlg))).toBe(0);
        if (r[i].stdAlg) expect(solver.distance(applyMoves(held, r[i].stdAlg!))).toBe(0);
        expect(r[i].optimal).toBeLessThanOrEqual(r[i].movesUsed);
      });
    }
  });

  it("flags: ≥ 4 over the std alg, else ≥ 5 over optimal", () => {
    const job = pairJobs(solves.s13, factsFor("s13"))[0];
    const five = parseAlg("U R U R U");
    expect(finishPair({ ...job, movesUsed: 11, stdAlgMoves: 7 }, five)!.flag).toBe(true);
    expect(finishPair({ ...job, movesUsed: 10, stdAlgMoves: 7 }, five)!.flag).toBe(false);
    expect(finishPair({ ...job, movesUsed: 10, stdAlgMoves: null }, five)).toMatchObject({ flag: true, excess: 5, optimal: 5 });
    expect(finishPair({ ...job, movesUsed: 9, stdAlgMoves: null }, five)!.flag).toBe(false);
    expect(finishPair(job, null)).toBeNull();
  });

  it("the other pairs open at each pair's start: case, a stuck piece, std alg and optimal", () => {
    const r = eff("s13");
    const brief2 = (o: NonNullable<PairEfficiency["others"]>[number]) => [o.slot, o.caseId, o.trapped, o.stdAlgMoves, o.optimal];
    expect(r.map((p) => [p.group, p.trapped, (p.others ?? []).map(brief2)])).toEqual([
      ["Edge In Slot", false, [["FR", "F2L 14", false, 8, 6], ["BL", null, true, null, 6], ["BR", "F2L 29", false, 8, 6]]],
      [null, true, [["FR", "F2L 4", false, 4, 4], ["BR", "F2L 29", false, 8, 6]]],
      ["Corner In Slot", false, [["BR", null, true, null, 7]]],
      ["Corner In Slot", false, []],
    ]);
    // each option's optimal and algorithm solve that pair from the same start
    const jobs = pairJobs(solves.s13, factsFor("s13"));
    jobs.forEach((j, i) =>
      j.others.forEach((o, k) => {
        const held = reframe(j.state, j.frame);
        const solver = stageSolver(o.stage);
        const opt = r[i].others![k];
        expect(solver.distance(applyMoves(held, opt.optimalAlg!))).toBe(0);
        if (opt.stdAlg) expect(solver.distance(applyMoves(held, opt.stdAlg))).toBe(0);
      })
    );
  });

  it("nothing for other methods or without a cross face", () => {
    expect(computePairEfficiency({ ...solves.s13, method: "Roux" }, factsFor("s13"))).toEqual([]);
    expect(computePairEfficiency({ ...solves.s13, cfop: (solves.s13.cfop ?? []).map((b) => ({ ...b, detail: undefined })) }, factsFor("s13"))).toEqual([]);
  });
});
