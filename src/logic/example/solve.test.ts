/** Measured by hand over 3,000 scrambles (docs/coach/12-example-solves.md); here fewer, so that the suite stays quick. */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { FRAMES, applyMoves, checks, isSolved, parseAlg, statesEqual, toFaceTurns, view } from "@wodzik/cubecore/core";
import { randomState, seededRandom } from "@wodzik/cubecore/solve";
import { joinWritten } from "../f2lPatterns/good";
import { SLOT_WORDS } from "../f2lPatterns/held";
import { frameForBottom } from "../trainerCatalog";
import { difference, exampleSteps } from "./side";
import { workOut } from "./solver";
import type { ExampleSolve } from "./types";

setDefaultTimeout(120_000);
const NONE = { oll: {}, pll: {} };
const random = seededRandom(4);
const states = Array.from({ length: 60 }, () => randomState({ random }));
const frame = frameForBottom("U");
const solved = await Promise.all(states.map(async (state) => ({ state, e: (await workOut({ state, frameId: frame.id, algs: NONE })).solve! })));
const turns = (e: ExampleSolve, kind: string) => e.steps.filter((s) => s.kind === kind).reduce((a, s) => a + s.tokens.length, 0);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe("an example solve", () => {
  test("solves the cube, step by step, white down", () => {
    for (const { state, e } of solved) {
      expect(FRAMES[e.frameId].face.D).toBe("U");
      let v = view(state, FRAMES[e.frameId]);
      const open = new Set(checks.SLOTS.filter((s) => !checks.pairSolved(v, s)));
      for (const s of e.steps) {
        // what is written is what is turned
        expect(toFaceTurns(s.written).moves.length).toBeGreaterThan(0);
        expect(statesEqual(applyMoves(v, toFaceTurns(s.written).moves), applyMoves(v, s.tokens.join(" ")))).toBe(true);
        v = applyMoves(v, s.tokens.join(" "));
        expect(checks.crossSolved(v)).toBe(true);
        if (s.kind === "pair") {
          expect(checks.pairSolved(v, s.slot!)).toBe(true);
          open.delete(s.slot!);
        }
        for (const done of checks.SLOTS.filter((x) => !open.has(x) && s.kind === "pair")) expect(checks.pairSolved(v, done)).toBe(true);
      }
      expect(isSolved(v)).toBe(true);
    }
  });
  test("takes about the turns of a good human, not of a computer", () => {
    // medians of 4,718 reconstructions: cross 6, F2L 30, last layer 25. In F2L an example made at rest is shorter
    expect(mean(solved.map((x) => turns(x.e, "cross")))).toBeWithin(5, 7.5);
    expect(mean(solved.map((x) => turns(x.e, "pair")))).toBeWithin(22, 31);
    expect(mean(solved.map((x) => turns(x.e, "oll") + turns(x.e, "pll") + turns(x.e, "auf")))).toBeWithin(20, 30);
  });
  test("says why, in a sentence, for every step", () => {
    for (const { e } of solved)
      for (const s of e.steps) {
        expect(s.reason).toMatch(/^[A-Z].*\.$/);
        expect(s.reason).not.toMatch(/undefined|null|NaN|\b1 turns/);
      }
  });
  test("the turns shown are the turns counted", () => {
    expect(joinWritten(["R U R'", "R U2", "y U R'"])).toBe("R y R'");
    expect(joinWritten(["F' U2 F", "", "F U F'"])).toBe("F' U2 F2 U F'");
    expect(joinWritten(["U", "U'"])).toBe("");
    for (const { e } of solved)
      for (const s of e.steps.filter((x) => x.kind === "pair")) {
        const shown = s.written.split(" ").filter((t) => !/[xyz]/.test(t));
        // a slice is two turns of the cube, d one that may meet a U
        if (!shown.some((t) => /[MSEd]/.test(t))) expect(shown).toHaveLength(s.tokens.length);
      }
  });
  test("the cross names the pair that really comes next", () => {
    for (const { e } of solved) {
      const [cross, next] = e.steps;
      if (cross.kind !== "cross" || next?.kind !== "pair") continue;
      expect(cross.reason).toEndWith(`the ${SLOT_WORDS[next.slot!]} pair takes ${next.tokens.length} turns.`);
    }
  });
  test("as steps with the position before each", () => {
    for (const { state, e } of solved.slice(0, 20)) {
      const steps = exampleSteps(e, state);
      expect(steps[0].state.join()).toBe(state.join());
      const last = steps.at(-1)!;
      expect(isSolved(applyMoves(view(last.state, FRAMES[last.frameId]), toFaceTurns(last.line.tokens.join(" ")).moves))).toBe(true);
      expect(difference(steps, steps)).toStartWith("Up to the last layer");
    }
  });
  test("with the solver's own algorithms, where they do it", async () => {
    // Sune under the name of the first OLL that comes up as one; a wrong one is passed over
    const { state, e } = solved.find((x) => x.e.steps.some((s) => s.kind === "oll"))!;
    const oll = e.steps.find((s) => s.kind === "oll")!;
    const own = parseAlg(oll.written).length ? oll.written.replace(/^U['2]? /, "") : "";
    const mine = (await workOut({ state, frameId: frame.id, algs: { oll: { [oll.caseId!]: own }, pll: {} } })).solve!.steps.find((s) => s.kind === "oll")!;
    expect(mine.reason).toBe(`Your algorithm for ${oll.caseId}.`);
    const wrong = (await workOut({ state, frameId: frame.id, algs: { oll: { [oll.caseId!]: "R U R'" }, pll: {} } })).solve!.steps.find((s) => s.kind === "oll")!;
    expect(wrong.written).toBe(oll.written);
  });
});
