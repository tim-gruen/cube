import { describe, expect, test } from "bun:test";
import { type Face, applyMoves, formatMove, invertMove, parseAlg, reframe, solvedState, statesEqual, toCubies, unreframe, view, checks } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import { stageSolver } from "@wodzik/cubecore/solve";
import type { SolveRecord } from "../../types/solve";
import { frameForBottom } from "../trainerCatalog";
import { type CrossRead, LENGTH_CHOICES, choiceText, crossOptimum, crossTally, crossWords, drawLength, fitsChoice, practiceOf, readCrossSolve, stateWithCross } from "./crossSolves";

/** mulberry32: the same draws every time. */
const seeded = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const inverse = (alg: string) => parseAlg(alg).reverse().map((m) => formatMove(invertMove(m))).join(" ");

describe("the length", () => {
  test("is one of the chosen ones, each as often", () => {
    const random = seeded(1);
    for (const c of LENGTH_CHOICES) {
      const n = Array.from({ length: 400 }, () => drawLength(c, random));
      expect(n.every((x) => fitsChoice(x, c) && x >= 1 && x <= 8)).toBe(true);
      if (c === "5-6") expect(Math.abs(n.filter((x) => x === 5).length - 200)).toBeLessThan(50);
      if (c === "mixed") expect(n.filter((x) => x === 6).length).toBeGreaterThan(150);
    }
    expect([choiceText("1"), choiceText("6"), choiceText("5-6"), choiceText("mixed")]).toEqual(["1 turn", "6 turns", "5 or 6 turns", "any length"]);
  });
});

describe("the cube", () => {
  test("has a cross of exactly that length on that colour, by cubecore's own solver", () => {
    const random = seeded(2);
    const solver = stageSolver(CFOP_TRAINERS.cross());
    for (const face of ["U", "D", "F", "R"] as Face[]) {
      const frame = frameForBottom(face);
      for (let n = 1; n <= 8; n++)
        for (let i = 0; i < 5; i++) {
          const s = stateWithCross(n, frame, random);
          expect(solver.distance(s, { frame })).toBe(n);
          expect(crossOptimum(s, frame)).toBe(n);
          expect(practiceOf(s, face)).toEqual({ length: n, face });
        }
    }
    // set up by hand with the cross done
    expect(practiceOf(solvedState(), "U")).toEqual({ length: 0, face: "U" });
    expect(() => stateWithCross(9, frameForBottom("U"), random)).toThrow();
  });

  test("is random but for the cross: every other piece is anywhere, as often", () => {
    const random = seeded(3);
    const frame = frameForBottom("U");
    const N = 6000;
    const corner = Array.from({ length: 8 }, () => new Array(24).fill(0));
    const edge = Array.from({ length: 8 }, () => new Array(24).fill(0));
    let parity = 0;
    for (let i = 0; i < N; i++) {
      const c = toCubies(reframe(stateWithCross(5, frame, random), frame))!;
      c.cp.forEach((id, pos) => corner[id][pos * 3 + c.co[pos]]++);
      c.ep.forEach((id, pos) => (id < 4 || id > 7) && edge[id < 4 ? id : id - 4][pos * 2 + c.eo[pos]]++);
      let odd = 0;
      for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) if (c.cp[a] > c.cp[b]) odd ^= 1;
      parity += odd;
    }
    const chi = (xs: number[]) => xs.reduce((a, x) => a + (x - N / 24) ** 2 / (N / 24), 0);
    // 23 degrees of freedom: over 60 once in 30 000
    for (const xs of corner) expect(chi(xs)).toBeLessThan(60);
    // the other edges have the places the cross leaves, and it is not anywhere as often: only that nothing sticks
    for (const xs of edge) expect(Math.max(...xs)).toBeLessThan((N / 24) * 1.5);
    expect(Math.abs(parity - N / 2)).toBeLessThan(200);
  });
});

/** Cross, one pair, the rest: a solve with the times said ("R:900" waits 900 ms before R). */
const CROSS = "F' D R2 D'";
const REST = inverse("L' U' L L U L' B' U' B U B U2 B'");
function solve(timed: string, id = "a", more: Partial<SolveRecord> = {}): SolveRecord {
  let t = 5000;
  const moves = `${timed} ${REST}`.split(" ").flatMap((x) => {
    const [m, gap] = x.split(":");
    const one = (move: string, ms: number) => ({ move, timestamp: (t += ms), relativeMs: t - 5120, phase: "active" as const });
    return m.endsWith("2") ? [one(m[0], Number(gap ?? 120)), one(m[0], 120)] : [one(m, Number(gap ?? 120))];
  });
  const scramble = inverse(moves.map((m) => m.move).join(" "));
  return { id, scramble, moves, timeMs: t - 5120, endedAt: 1, isDNF: false, crossPractice: practiceOf(applyMoves(solvedState(), scramble), "D"), ...more } as unknown as SolveRecord;
}

describe("the solve", () => {
  /** The shortest of this one is 2; said to be 4, the words are those of a cross without a detour. */
  const four = { crossPractice: { length: 4, face: "D" as const } };
  test("the cross against the shortest, its stop, the wait for the pair", () => {
    const r = readCrossSolve(solve(`${CROSS} R:300 U R'`, "a", four)) as CrossRead;
    expect(r).toMatchObject({ length: 4, moves: 4, over: 0, stopMs: 0, waitMs: 300 });
    expect(crossWords(r)!.what).toMatch(/without a stop\. Then the \w+-\w+ pair right after it, 0\.3 s\.$/);
    expect(crossWords(r)!.next).toBeNull();
  });

  test("one thing for the next solve: the cross first, then the pair", () => {
    const stopped = readCrossSolve(solve("F' D:900 R2 D' R:1200 U R'")) as CrossRead;
    expect(stopped).toMatchObject({ stopMs: 900, waitMs: 1200 });
    expect(crossWords(stopped)).toMatchObject({ what: expect.stringMatching(/with a stop of 0\.9 s\. Then 1\.2 s to the \w+-\w+ pair\.$/), next: expect.stringContaining("all of the cross") });
    const late = readCrossSolve(solve(`${CROSS} R:1200 U R'`, "a", four)) as CrossRead;
    expect(crossWords(late)!.next).toMatch(/^When the cross was done, its corner was .* and its edge .*\. Next time find the pair before your first turn\.$/);
    const long = readCrossSolve(solve(`${CROSS} R:1200 U R'`)) as CrossRead;
    expect(long).toMatchObject({ length: 2, moves: 4, over: 2 });
    expect(crossWords(long)!.next).toContain("Look for the cross in 2");
  });

  test("a pair that went in with the cross: its turns are not held against the shortest cross, in the words or the tally", () => {
    // the cross alone is one turn, D'; the pair goes in before it
    const x = solve("R U R' D'", "x");
    const r = readCrossSolve(x) as CrossRead;
    expect(r).toMatchObject({ length: 1, moves: 4, over: null, waitMs: null });
    expect(crossWords(r)!.what).toMatch(/^Cross and the \w+-\w+ pair in one, 4 turns, without a stop\.$/);
    expect(crossWords(r)!.next).toBeNull();
    expect(crossWords({ ...r, stopMs: 900 })!.next).toContain("all of the cross");
    expect(crossTally([x], "D")).toMatchObject({ n: 1, read: 1, over: null, waitMs: null });
  });

  test("another colour, missing turns, no turns, no mark: nothing is made up", () => {
    const s = solve(`${CROSS} R U R'`);
    expect(readCrossSolve({ ...s, moves: [...s.moves], crossPractice: { length: 5, face: "U" } })).toBe("colour");
    expect(crossWords("colour")!.next).toBeNull();
    expect(readCrossSolve({ ...s, moves: s.moves.slice(1) })).toBeNull();
    expect(readCrossSolve({ ...s, moves: [] })).toBeNull();
    expect(readCrossSolve({ ...s, moves: [...s.moves], crossPractice: undefined })).toBeNull();
    expect(readCrossSolve({ ...s, moves: [...s.moves], scramble: "no turns" })).toBeNull();
    expect(crossWords(null)).toBeNull();
  });

  test("the pair of these solves is really the first one", () => {
    const D = frameForBottom("D");
    const at = applyMoves(applyMoves(solvedState(), solve(CROSS).scramble), CROSS);
    expect(checks.crossSolved(view(at, D))).toBe(true);
    expect(statesEqual(unreframe(reframe(at, D), D), at)).toBe(true);
  });
});

describe("the tally", () => {
  const timed = (id: string, wait: number, length: number, more: Partial<SolveRecord> = {}) => solve(`${CROSS} R:${wait} U R'`, id, { crossPractice: { length, face: "D" }, timeMs: 20_000, ...more });
  test("by length, only those that count, on this colour", () => {
    const t = crossTally([timed("a", 400, 4, { planMs: 30_000 }), timed("b", 800, 4), timed("z", 9000, 0), timed("c", 1000, 3, { timeMs: 14_000 }), timed("d", 9000, 4, { excluded: true }), timed("e", 9000, 4, { isDNF: true }), solve(CROSS, "f", { crossPractice: { length: 4, face: "U" } }), solve(CROSS, "g", { crossPractice: undefined })], "D")!;
    expect(t).toMatchObject({ n: 3, read: 3, flowing: 3, waitMs: 800, planMs: 30_000, timeMs: 18_000 });
    expect(t.over).toBeCloseTo(1 / 3);
    expect(t.lengths).toEqual([
      { length: 3, n: 1, read: 1, over: 1, waitMs: 1000, timeMs: 14_000 },
      { length: 4, n: 2, read: 2, over: 0, waitMs: 600, timeMs: 20_000 },
    ]);
  });
  test("solves without turns still have a time", () => {
    expect(crossTally([timed("a", 400, 6, { moves: [] })], "D")).toMatchObject({ n: 1, read: 0, over: null, waitMs: null, timeMs: 20_000 });
    expect(crossTally([], "D")).toBeNull();
  });
});
