import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { FRAMES, checks, decodeState } from "@wodzik/cubecore/core";
import { solves as fixtures } from "../insights/testFixtures";
import { type F2lOptions, type LostWay, syntheticF2ls } from "../../testing/syntheticF2l";
import { knownWays } from "../../services/f2lPatterns";
import { goodSolution, solves } from "./good";
import { heldSlot, heldTokens } from "./held";
import { readF2l } from "./read";
import { rawOfAttempt, rawOfSolve, rowOf } from "./rows";

// hundreds of F2Ls are made up and read
// heavy statistics, not a measure of speed: a busy machine takes several times as long
setDefaultTimeout(180_000);

const readAll = (o: F2lOptions) =>
  syntheticF2ls(o).map(({ attempt: a, missed }) => ({ missed, read: readF2l({ start: decodeState(a.caseState!)!, frame: FRAMES[a.frameId!], moves: a.moves, beat: 60_000 / a.pace!, known: knownWays() }) }));

describe("a good solution", () => {
  test("solves the pair, keeps the others and the cross, for every pair of random F2Ls", () => {
    let turns = 0;
    const made = syntheticF2ls({ tries: 60, miss: 0 });
    for (const { attempt: a } of made) {
      const { views, turns: ts, pairs } = readF2l({ start: decodeState(a.caseState!)!, frame: FRAMES[a.frameId!], moves: a.moves, beat: 500 });
      for (const p of pairs) {
        const before = views[p.first ? ts[p.first - 1].last + 1 : 0];
        for (const slot of checks.SLOTS.filter((s) => !checks.pairSolved(before, s))) expect(solves(before, slot, goodSolution(before, slot)!.tokens)).toBe(true);
        turns += p.good?.turns ?? 0;
      }
    }
    // what a person turns, not the fewest possible (about 22)
    expect(turns / made.length).toBeGreaterThan(26);
    expect(turns / made.length).toBeLessThan(34);
  });
});

describe("turns that achieve nothing", () => {
  test("correct F2Ls have next to none (1 in 100 at most here)", () => {
    const all = readAll({ tries: 100, miss: 0 });
    expect(all.filter((x) => x.read.lost.length).length).toBeLessThanOrEqual(1);
    expect(all.every((x) => x.read.pairs.every((p, i, l) => p.n === (i ? l[i - 1].n + l[i - 1].slots.length : 1)))).toBe(true);
  });
  for (const [way, share] of [
    ["to-and-fro", 0.7],
    ["undone", 0.7],
    ["detour", 0.55],
  ] as [LostWay, number][])
    test(`${way}: most planted ones are found, at their pair`, () => {
      let planted = 0;
      let found = 0;
      let elsewhere = 0;
      for (const { missed, read } of readAll({ tries: 80, miss: 0.3, lostWay: { [way]: 1 }, seed: 5 })) {
        const has = (slot: string) => read.lost.some((l) => read.pairs[l.pair].slots.includes(slot as checks.Slot));
        planted += missed.length;
        found += missed.filter((m) => has(m.slot)).length;
        elsewhere += read.lost.filter((l) => !missed.some((m) => read.pairs[l.pair].slots.includes(m.slot))).length;
      }
      expect(found / planted).toBeGreaterThan(share);
      expect(elsewhere).toBeLessThanOrEqual(2);
    });
});

test("on the fastest beat, the top turned to and fro on the beat is no slip", () => {
  const slow = readAll({ tries: 30, miss: 0.5, lostWay: { "to-and-fro": 1 }, pace: 120, seed: 9 });
  const fast = readAll({ tries: 30, miss: 0.5, lostWay: { "to-and-fro": 1 }, pace: 240, seed: 9 });
  const found = (xs: typeof slow) => xs.reduce((a, x) => a + x.read.lost.length, 0);
  expect(found(slow)).toBeGreaterThan(15);
  expect(found(fast)).toBeGreaterThan(found(slow) * 0.8);
});

describe("as held", () => {
  const cross = FRAMES[syntheticF2ls({ tries: 1 })[0].attempt.frameId!];
  test("without a turn of the cube nothing changes; a cube that is not cross down says nothing", () => {
    expect(checks.SLOTS.map((s) => heldSlot(s, cross, cross))).toEqual([...checks.SLOTS]);
    expect(heldTokens(["R", "U2", "L'"], cross, cross)).toEqual(["R", "U2", "L'"]);
    expect(heldSlot("FR", cross, FRAMES.find((f) => f.face.D !== cross.face.D)!)).toBeNull();
  });
  test("the cube turned round: front right is back left, R is L", () => {
    const round = FRAMES.find((f) => f.face.D === cross.face.D && f.face.F === cross.face.B)!;
    expect(heldSlot("FR", cross, round)).toBe("BL");
    expect(heldTokens(["R", "F'"], cross, round)).toEqual(["L", "B'"]);
  });
});

describe("rows", () => {
  test("a recorded solve and a try both give four pairs whose turns add up", () => {
    const rec = Object.values(fixtures)[0];
    const row = rowOf(rawOfSolve(rec, rec.cfop!)!)!;
    expect(row.src).toBe("solve");
    expect(row.pairs.reduce((a, p) => a + p.used, 0)).toBe(row.used);
    expect(row.pairs.every((p) => p.wait !== null)).toBe(true);
    const [{ attempt }] = syntheticF2ls({ tries: 1, miss: 0 });
    const mine = rowOf(rawOfAttempt(attempt)!)!;
    expect(mine.pairs.length).toBe(4);
    expect(mine.pairs[0].wait).toBeNull();
    expect(mine.used).toBe(attempt.moveCount);
  });
  test("an old or other record is no F2L of the drill", () => {
    const [{ attempt }] = syntheticF2ls({ tries: 1 });
    expect(rawOfAttempt({ ...attempt, type: "cross" } as typeof attempt)).toBeNull();
    expect(rawOfAttempt({ ...attempt, caseState: undefined })).toBeNull();
  });
});
