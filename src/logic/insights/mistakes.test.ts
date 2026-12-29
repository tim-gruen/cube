import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { applyMoves, solvedState, view } from "@wodzik/cubecore/core";
import type { SolveRecord } from "../../types/solve";
import { computeFacts } from "./facts";
import { buildVerdict } from "./verdict";
import { slotContents } from "./pairMistakes";
import { compareAlg, reduceGroups } from "./algCompare";
import { crossDownFrame, heldLetter, heldName } from "./held";
import { solves } from "./testFixtures";
import { computeStageBoundaries } from "../stageDetection/methodTracker";
import { cfopStageDetector } from "../stageDetection/cfopStages";

/** 05-spec-addendum-mistakes.md 6.2: synthetic records A–F (cross on physical D: held = raw letters). */
const synthetic = JSON.parse(readFileSync(join(import.meta.dir, "__fixtures__", "synthetic.json"), "utf8")) as Record<"A" | "B" | "C" | "D" | "E" | "F", SolveRecord>;
const factsOf = (r: SolveRecord) => computeFacts(r)!;
const stages = (r: SolveRecord) => r.cfop.map((b) => `${b.stage}@${b.moveIndex}`).join(" ");
const strip = <T extends { fromMs: number; toMs: number }>({ fromMs: _a, toMs: _b, ...m }: T) => m;

describe("synthetic records — boundaries first", () => {
  it("each record's stage boundaries are as listed", () => {
    expect(stages(synthetic.A)).toBe("cross@0 f2l-1@0 f2l-2@0 f2l-3@11 f2l-4@16 oll@16 pll@16 auf@16");
    expect(stages(synthetic.B)).toBe("cross@0 f2l-1@0 f2l-2@0 f2l-3@0 f2l-4@15 oll@15 pll@15 auf@15");
    expect(stages(synthetic.C)).toBe("cross@0 f2l-1@0 f2l-2@0 f2l-3@4 f2l-4@21 oll@34 pll@55 auf@56");
    expect(stages(synthetic.D)).toBe("cross@0 f2l-1@0 f2l-2@0 f2l-3@0 f2l-4@8 oll@8 pll@8 auf@8");
    expect(stages(synthetic.E)).toBe("cross@0 f2l-1@0 f2l-2@0 f2l-3@0 f2l-4@0 oll@0 pll@24 auf@24");
    expect(stages(synthetic.F)).toBe("cross@0 f2l-1@0 f2l-2@0 f2l-3@0 f2l-4@0 oll@0 pll@37 auf@37");
  });
  it("partition holds for every synthetic record", () => {
    for (const r of Object.values(synthetic)) {
      const f = factsOf(r);
      expect(f.budget.turningMs + f.budget.mistakesMs + Object.values(f.budget.idle).reduce((a, x) => a + x, 0)).toBe(f.timeMs);
      for (const u of f.units) expect(u.lookMs + u.aufMs + u.pauseMs + u.turnMs + u.mistakeMs).toBe(u.totalMs);
    }
  });
});

describe("F2L pair mistakes (addendum 2.1)", () => {
  it("A — misslot, not parked: FR's pair into BR for 0.9 s", () => {
    const f = factsOf(synthetic.A);
    expect(f.mistakes.map(strip)).toEqual([{ kind: "misslot", unit: "f2l-3", fromMove: 4, toMove: 5, ms: 900, pair: "FR", slot: "BR", atMove: 4 }]);
    expect(f.units.find((u) => u.id === "f2l-3")!.pairMistake).toBe(true);
    const v = buildVerdict({ rec: synthetic.A, facts: f, earlier: [] });
    expect(v.bad[0]).toMatchObject({ id: "mistake:pair", ms: 900, title: "Pair FR went into slot BR" });
    expect(v.bad[0].drill).toEqual({ type: "trainer", trainer: "f2l", stage: "f2l-3", slot: "FR" });
  });
  it("B — twisted, not parked: the corner twisted; the adjacent R' R is not also an undo", () => {
    const f = factsOf(synthetic.B);
    expect(f.mistakes.map(strip)).toEqual([{ kind: "twisted", unit: "f2l-4", fromMove: 3, toMove: 4, ms: 900, pair: "FR", slot: "FR", atMove: 3, twist: { corner: true, edge: false } }]);
  });
  it("C — broken pair: F' U' F takes FR apart, 1.65 s until it is back; the U' U at 13–14 is a misturn", () => {
    const f = factsOf(synthetic.C);
    expect(f.mistakes.map(strip)).toEqual([
      { kind: "pairBroken", unit: "f2l-4", fromMove: 5, toMove: 9, ms: 1650, pair: "FR", slot: "FR", atMove: 5 },
      { kind: "undo", unit: "f2l-4", fromMove: 13, toMove: 14, ms: 450, top: true },
    ]);
  });
  it("D — a trigger through a solved slot is nothing", () => {
    expect(factsOf(synthetic.D).mistakes).toEqual([]);
  });
  it("a pair in place only for a moment inside another pair's insert was never finished: a wait after it stays a wait", () => {
    const scramble = "D' F L D' L' D L D L' L' F' L D L D' L' L D' D' L' D' L D' L' D' D' L D L' D' L D L' L' D' L D L' D' L R' D' R D R D R' D' B' L R' U B F";
    const at = [0, 150, 374, 523, 655, 844, 1508, 1659, 1850, 2007, 3645, 3774, 3927, 4054, 4514, 4646, 4834, 4955, 5114, 5276, 5409, 6452, 6593, 6782, 6929, 7102, 7222, 7354, 7899, 8019, 8120, 8235, 8331, 8428, 8521, 8631, 8725, 8842, 9459, 9613, 9743, 9889, 9977, 10086, 10227, 10368, 10487, 10612, 10737, 10869, 10996, 11115, 11236, 11378];
    const moves = "F' B' U' R L' B D R D' R' D' R' D R L' D L D' L' D L L D' L' D L D' L' D D L D L' D L D D L' L D L' D' L' F L L D' L' D' L D L' F' D".split(" ").map((move, i) => ({ move, relativeMs: at[i] }));
    const cfop = computeStageBoundaries(cfopStageDetector, moves, applyMoves(solvedState(), scramble));
    const f = factsOf({ id: "x", method: "CFOP", startMethod: "cube-move", endedAt: 0, timeMs: at.at(-1)!, moves, cfop, scramble } as unknown as SolveRecord);
    expect(f.mistakes).toEqual([]);
    expect(f.units.find((u) => u.id === "f2l-2")!.gapMs).toBe(1638);
  });
});

describe("algorithm mistakes (addendum 2.2)", () => {
  it("E — misrecognition: Aa done on an Ab; the look stays PLL recognition", () => {
    const f = factsOf(synthetic.E);
    const pll = f.units.find((u) => u.id === "pll")!;
    expect(pll.case).toMatchObject({ name: "Ab", done: false });
    expect(pll.alg).toEqual({ kind: "misrecognition", did: "Aa", was: "Ab", atMove: 1, cleanAt: 12, finalCase: "Aa" });
    expect(f.mistakes.map(strip)).toEqual([{ kind: "alg", unit: "pll", fromMove: 1, toMove: 13, ms: 2120 }]);
    expect(pll.broken).toBeUndefined();
    expect(f.budget.idle.pll_recog).toBe(400);
    const v = buildVerdict({ rec: synthetic.E, facts: f, earlier: [] });
    expect(v.bad[0]).toMatchObject({ id: "mistake:alg:pll", ms: 2120, title: "You did the PLL Aa — the case was PLL Ab" });
  });
  it("F — execution error, restart: U instead of U' at move 10, all of it undone, then T cleanly", () => {
    const f = factsOf(synthetic.F);
    const pll = f.units.find((u) => u.id === "pll")!;
    expect(pll.case).toMatchObject({ name: "T", done: true, setup: 22 });
    expect(pll.alg).toEqual({ kind: "execution", restart: true, alg: "R U R' U' R' F R2 U' R' U' R U R' F'", step: 10, expected: "U'", played: "U", atMove: 11, slip: { alg: "R U R' U' R' F R2 U' R' U' R U R' F'", token: 9, right: "U'", made: "U" } });
    expect(f.mistakes.map(strip)).toEqual([{ kind: "alg", unit: "pll", fromMove: 10, toMove: 23, ms: 2760 }]);
  });
});

describe("helpers", () => {
  it("slotContents: solved — every slot holds its own built pair; after R U R' FR holds neither FR piece", () => {
    const solved = slotContents(view(solvedState(), crossDownFrame("D")));
    for (const q of ["FR", "FL", "BL", "BR"] as const) expect(solved[q]).toEqual({ corner: q, edge: q, formed: true, downOk: true, edgeOk: true });
    const after = slotContents(view(applyMoves(solvedState(), "R U R'"), crossDownFrame("D")));
    expect(after.FR.corner).not.toBe("FR");
    expect(after.FR.edge).not.toBe("FR");
  });
  it("reduceGroups: R L' L R' and R U U' R' cancel; R L' is one group", () => {
    expect(reduceGroups(["R", "L'", "L", "R'"])).toEqual([]);
    expect(reduceGroups(["R", "U", "U'", "R'"])).toEqual([]);
    expect(reduceGroups(["R", "L'"])).toEqual([{ axis: 1, net: { R: 1, L: 3 }, from: 0, to: 1 }]);
  });
  it("compareAlg: solve 1's PLL against Ab — move 4, L' instead of L2", () => {
    const r = solves.s1;
    const fr = crossDownFrame(r.cfop.find((b) => b.stage === "cross")!.detail as "U");
    const held = r.moves.slice(53, 128).map((m) => heldLetter(fr, m.move));
    expect(compareAlg("pll", "Ab", held)).toMatchObject({ alg: "F R' F L2 F' R F L2 F2", y: 0, step: 4, expected: "L2", played: "L'" });
  });
  it("heldName: letters for the cross on the bottom (white cross down: the top layer's D is a U)", () => {
    const r = solves.s13;
    const name = heldName(r, r.cfop);
    const raw = r.moves.map((m) => m.move);
    const dIndex = raw.findIndex((m) => m[0] === "D");
    expect(name(dIndex)[0]).toBe("U");
    expect(heldName(r, r.cfop, new Map([[0, "x"]]))(0)).toBe("x");
  });
});
