import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { FACES, type Face, applyMoves, parseAlg, reframe, statesEqual } from "@wodzik/cubecore/core";
import { stageSolver } from "@wodzik/cubecore/solve";
import { frameForBottom } from "../trainerCatalog";
import { heldLetter, physicalAlg, physicalLetter } from "./held";
import { compareJob, fingerScore, finishCompare, reachesGoal, solveCompareJob } from "./stepCompare";
import { factsFor, solves } from "./testFixtures";

const rec = solves.s13;
const facts = factsFor("s13");
const bs = rec.cfop ?? [];
const jobOf = (unit: string) => compareJob(rec, facts, bs, unit)!;
const compare = (unit: string) => {
  const job = jobOf(unit);
  return { job, c: finishCompare(job, solveCompareJob(job)) };
};

describe("held ↔ physical letters", () => {
  it("round-trips every face and suffix, for every bottom colour", () => {
    for (const bottom of FACES as readonly Face[]) {
      const frame = frameForBottom(bottom);
      for (const f of FACES) for (const s of ["", "'", "2"]) expect(heldLetter(frame, physicalLetter(frame, f + s))).toBe(f + s);
    }
  });

  it("held letters on the reframed state = physical letters on the physical state", () => {
    const job = jobOf("f2l-1");
    const held = "D F' U2 F D' R U L' B2";
    const physical = physicalAlg(job.frame, held);
    expect(physical).not.toBe(held); // white down: the held letters are not the cube's
    expect(statesEqual(reframe(applyMoves(job.state, physical), job.frame), applyMoves(reframe(job.state, job.frame), held))).toBe(true);
  });
});

describe("compare a step with the optimal / the standard algorithm (solve 13)", () => {
  it("pair 1 (FL, F2L 34): optimal 5 incl. D F' U2 F D', std L' U L U2 L' U L", () => {
    const { job, c } = compare("f2l-1");
    expect(job.slot).toBe("FL");
    expect(c.optimal.length).toBeGreaterThanOrEqual(1);
    expect(c.optimal.length).toBeLessThanOrEqual(3);
    expect(c.optimal.every((a) => a.moves === 5)).toBe(true);
    expect(c.optimal.map((a) => a.held)).toContain("D F' U2 F D'");
    expect(c.alg?.held).toBe("L' U L U2 L' U L");
    expect(c.alg?.moves).toBe(7);
  });

  it("pair 2 (BL, a piece stuck): optimal 5, no standard algorithm", () => {
    const { job, c } = compare("f2l-2");
    expect(job.slot).toBe("BL");
    expect(job.done).toEqual(["FL"]);
    expect(c.optimal[0].moves).toBe(5);
    expect(c.alg).toBeNull();
  });

  it("pairs 3 (FR, F2L 30) and 4 (BR, F2L 27)", () => {
    const p3 = compare("f2l-3");
    expect(p3.job.slot).toBe("FR");
    expect(p3.c.optimal[0].moves).toBe(7);
    expect(p3.c.alg?.held).toBe("U' R U R' U' R U R'");
    const p4 = compare("f2l-4");
    expect(p4.job.slot).toBe("BR");
    expect(p4.c.optimal[0].moves).toBe(7);
    expect(p4.c.alg?.held).toBe("U' R' U2 R' F R F' R");
  });

  it("every alternative, applied to the step's start, solves the step (physical on the state; held on the reframed state)", () => {
    for (const unit of ["cross", "f2l-1", "f2l-2", "f2l-3", "f2l-4"]) {
      const { job, c } = compare(unit);
      const alts = [...c.optimal, ...(c.alg ? [c.alg] : [])];
      expect(alts.length).toBeGreaterThan(0);
      const solver = stageSolver(job.stage);
      for (const a of alts) {
        expect(reachesGoal(job, a.physical)).toBe(true);
        expect(solver.distance(applyMoves(reframe(job.state, job.frame), a.held))).toBe(0);
      }
      // and the user's own start is not solved already
      expect(reachesGoal(job, "")).toBe(false);
    }
  });

  it("the cross optimal solves the cross, at the cross's optimal length", () => {
    const { job, c } = compare("cross");
    expect(job.kind).toBe("cross");
    expect(c.alg).toBeNull();
    const d = stageSolver(job.stage).distance(job.state, { frame: job.frame });
    for (const a of c.optimal) {
      expect(a.moves).toBe(d);
      expect(reachesGoal(job, a.physical)).toBe(true);
    }
  });

  it("a wrong sequence is not accepted; solutions that miss are dropped", () => {
    const job = jobOf("f2l-1");
    expect(reachesGoal(job, "R U R'")).toBe(false);
    expect(finishCompare(job, [parseAlg("R U R'")]).optimal).toEqual([]);
  });
});

describe("most finger-friendly", () => {
  it("R / U beat L / F beat B / D", () => {
    expect(fingerScore("R U R' U'")).toBeLessThan(fingerScore("L F L' F'"));
    expect(fingerScore("L F L' F'")).toBeLessThan(fingerScore("D B D' B'"));
  });

  it("the friendliest optimal comes first and is marked only when the others are worse", () => {
    const job = jobOf("f2l-1");
    const physical = (held: string) => parseAlg(physicalAlg(job.frame, held));
    const c = finishCompare(job, solveCompareJob(job));
    const scores = c.optimal.map((a) => fingerScore(a.held));
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    expect(c.optimal.filter((a) => a.friendly).length).toBeLessThanOrEqual(1);
    if (c.optimal[0].friendly) expect(scores[0]).toBeLessThan(scores[scores.length - 1]);
    // one solution: nothing to choose, no mark
    expect(finishCompare(job, [physical("D F' U2 F D'")]).optimal[0].friendly).toBe(false);
  });

  it("no step to compare: another method, a last-layer step", () => {
    expect(compareJob({ ...rec, method: "Roux" }, facts, bs, "f2l-1")).toBeNull();
    expect(compareJob(rec, facts, bs, "oll")).toBeNull();
  });
});
