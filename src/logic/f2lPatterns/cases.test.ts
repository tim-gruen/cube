import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { FRAMES, type State, applyMoves, checks, formatAlg, invert, parseAlg, simplify, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { F2L_CASES, recognizeF2L } from "@wodzik/cubecore/cfop";
import { SCRAMBLE_PRESETS, type StageDef, randomState, seededRandom, stageSolver } from "@wodzik/cubecore/solve";
import { f2lStage } from "@wodzik/cubecore/analyze";
import { algEffort } from "../crossCoach/algEffort";
import { F2L_WAYS } from "./cases";
import { clearlyBetter, easiestReading, goodSolution, solves, withAuf } from "./good";

setDefaultTimeout(180_000);

const SLOTS = checks.SLOTS;
const AUFS = ["", "U", "U2", "U'"];
const faces = (alg: string) => formatAlg(simplify(toFaceTurns(alg.replace(/[()]/g, " ")).moves)).split(" ").filter(Boolean);
const undone = (alg: string) => applyMoves(solvedState(), invert(simplify(toFaceTurns(alg).moves)));
/** Every case in every slot from every position of the top, all else solved. */
const positions = SLOTS.flatMap((slot) => F2L_CASES.flatMap((c) => AUFS.map((auf) => ({ slot, id: c.id, auf, v: applyMoves(undone(c.algs[slot]), auf) }))));
const solving = (v: State, slot: (typeof SLOTS)[number], alg: string) => AUFS.map((auf) => faces(withAuf(auf, alg.replace(/[()]/g, " ")))).find((t) => solves(v, slot, t));

describe("the recommended ways", () => {
  test("41 cases, four slots, four positions of the top: right case, solved, cross and other pairs kept, written as it is turned", () => {
    expect(positions.length).toBe(656);
    for (const { slot, id, v } of positions) {
      const good = goodSolution(v, slot)!;
      expect(good.caseId).toBe(id);
      expect(solves(v, slot, good.tokens)).toBe(true);
      expect(faces(good.written)).toEqual(good.tokens);
      expect(good.turns).toBe(good.tokens.length);
      // one U turn before it at most, nothing that takes itself back
      expect(good.written).not.toMatch(/U['2]? (y['2]? )?U/);
    }
  });

  test("they keep pairs that are in and a scrambled last layer", () => {
    const random = seededRandom(3);
    for (let n = 0; n < 300; n++) {
      const v = randomState({ solved: SCRAMBLE_PRESETS.f2l.solved, random });
      for (const slot of SLOTS) {
        const good = goodSolution(v, slot);
        if (good) expect(solves(v, slot, good.tokens)).toBe(true);
      }
    }
  });

  test("every way listed as fine solves its case", () => {
    for (const { slot, id, v } of positions) for (const alg of F2L_WAYS[slot][id]) expect(solving(v, slot, alg)).toBeDefined();
  });

  test("short, no turn of the whole cube on the way, B only as f", () => {
    for (const slot of SLOTS)
      for (const [id, [best]] of Object.entries(F2L_WAYS[slot])) {
        expect(faces(best).length).toBeLessThanOrEqual(11);
        expect(best.slice(2)).not.toMatch(/[xyz]/);
        if (id !== "F2L 24") expect(best).not.toContain("B");
      }
  });

  test("none is clearly worse than another way in use", () => {
    for (const { slot, id, v } of positions) {
      const good = goodSolution(v, slot)!;
      for (const alg of F2L_WAYS[slot][id].slice(1)) {
        const other = solving(v, slot, alg)!;
        if (good.turns - other.length >= 3) expect(`${slot} ${id}: ${alg} ${algEffort(good.written) - easiestReading(other) < 4}`).toBe(`${slot} ${id}: ${alg} true`);
      }
    }
  });
});

describe("reading face turns", () => {
  test("the easiest way to hold them: f instead of B, r instead of L, a y", () => {
    expect(easiestReading(faces("f R f'"))).toBeLessThanOrEqual(algEffort("f R f'"));
    expect(easiestReading(["B", "U", "B'"])).toBeLessThan(algEffort("B U B'"));
    expect(easiestReading(faces("F' r U r'"))).toBeLessThanOrEqual(algEffort("F' r U r'"));
    expect(easiestReading(faces("y' R U2 R' U' R U R'"))).toBeLessThanOrEqual(algEffort("R U2 R' U' R U R'"));
  });
  test("an algorithm never reads harder than it is written", () => {
    for (const { slot, id } of positions) {
      const best = F2L_WAYS[slot][id][0];
      if (!/[MSl]/.test(best)) expect(easiestReading(faces(best))).toBeLessThanOrEqual(algEffort(best) + 0.6);
    }
  });
});

describe("a better way is only shown against a clearly worse one", () => {
  test("the ways listed as fine: never", () => {
    for (const { slot, id, v } of positions) for (const alg of F2L_WAYS[slot][id]) expect(clearlyBetter(goodSolution(v, slot)!, solving(v, slot, alg)!)).toBe(false);
  });

  test("nor any solution one turn longer than the shortest there are", () => {
    const frame = FRAMES.find((f) => f.face.D === "D" && f.face.F === "F")!;
    const solver = stageSolver(f2lStage(["FR"]) as StageDef);
    let n = 0;
    for (const { slot, v } of positions.filter((p) => p.slot === "FR" && p.auf === "")) {
      const shortest = solver.solve(v, { frame })[0].length;
      const first = ["", "U", "U'", "R", "R'", "F", "F'"];
      for (const m of first)
        for (const s of solver.solve(m ? applyMoves(v, m) : v, { frame, all: true, limit: 10, maxDepth: m ? shortest : shortest + 1 })) {
          const own = formatAlg(simplify([...parseAlg(m), ...s])).split(" ").filter(Boolean);
          if (own.length > shortest + 1 || !solves(v, slot, own)) continue;
          n++;
          expect(clearlyBetter(goodSolution(v, slot)!, own)).toBe(false);
        }
    }
    expect(n).toBeGreaterThan(50);
  });

  test("detours are: the pair made into another case first, or in and out again", () => {
    let hits = 0;
    let n = 0;
    for (const { slot, id, v } of positions.filter((p) => p.slot === "FR"))
      for (const pre of ["R U R'", "R U' R'", "R U2 R' U"]) {
        const after = applyMoves(v, pre);
        const m = recognizeF2L(after, slot);
        if (!m || m === "solved" || m.id === id) continue;
        const own = faces(`${pre} ${goodSolution(after, slot)!.tokens.join(" ")}`);
        const good = goodSolution(v, slot)!;
        if (own.length < good.turns + 4) continue;
        n++;
        if (clearlyBetter(good, own)) hits++;
      }
    expect(n).toBeGreaterThan(50);
    expect(hits / n).toBeGreaterThan(0.85);
  });
});

test("a turn of the top before a d is one with it", () => {
  expect(withAuf("U'", "d R' U R")).toBe("y' R' U R");
  expect(withAuf("U", "d R' U R")).toBe("y' U2 R' U R");
  expect(withAuf("U2", "d' L U' L'")).toBe("y U L U' L'");
  expect(withAuf("", "d R' U R")).toBe("d R' U R");
  for (const auf of ["U", "U2", "U'"]) for (const d of ["d", "d'", "d2"]) expect(faces(withAuf(auf, `${d} R U R'`))).toEqual(faces(`${auf} ${d} R U R'`));
});
