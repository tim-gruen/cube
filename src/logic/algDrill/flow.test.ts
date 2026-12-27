import { describe, expect, test } from "bun:test";
import "../../testSetup";
import { FRAMES, applyMoves, checks, formatMove, frameFor, invert, parseAlg, solvedState, toFaceTurns, transformMoves, unreframe, view } from "@wodzik/cubecore/core";
import { OLL_CASES, PLL_CASES } from "@wodzik/cubecore/cfop";
import { loadAlgGroup } from "../../services/algorithmStore";
import { recognise, viewOf } from "../recognition/cues";
import { flowCase, flowParts, inTwoSteps, longestStop, readFlow, sideDoneFrom, statesOf } from "./flow";
import { BACK_AFTER, nextToSee, seeWeights, seenAfter } from "./see";

const F = frameFor("U", "F");
const cube = (alg: string, frame = F) => transformMoves(toFaceTurns(alg).moves, frame).map(formatMove);
const solvedBy = (alg: string) => unreframe(applyMoves(solvedState(), invert(toFaceTurns(alg).moves)), F);
const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
const SUNE = "R U R' U R U2 R'";
const EDGES = "F R U R' U' F'";
/** Turns 150 ms apart, but `wait` before those that begin a part. */
const played = (parts: [alg: string, wait: number][]) => {
  let at = 1000;
  return parts.flatMap(([alg, wait]) => cube(alg).map((move, i) => ({ move, at: (at += i === 0 ? wait : 150) })));
};

describe("from the last pair to the end", () => {
  test("the case: three pairs done, the last one open", () => {
    for (let i = 0; i < 80; i++) {
      const s = view(flowCase(F), F);
      expect(checks.crossSolved(s)).toBe(true);
      expect(checks.solvedPairs(s)).toHaveLength(3);
    }
  });
  test("reads the stop before each algorithm", () => {
    const t = readFlow(solvedBy(`U R U' R' ${SUNE} ${T}`), played([["U R U' R'", 0], [SUNE, 900], [T, 400]]), F)!;
    expect(t.oll).toEqual({ name: "OLL 27", waitMs: 900 });
    expect(t.pll).toEqual({ name: "T", waitMs: 400 });
    expect(longestStop(t)).toEqual({ kind: "oll", ms: 900 });
    expect([t.pairTurns, t.ollTurns, t.pllTurns]).toEqual([4, 11, 25]);
  });
  test("a stop after turning the top counts, and is told apart", () => {
    const t = readFlow(solvedBy(`R U R' U ${SUNE} ${T} U2`), played([["R U R'", 0], ["U", 200], [SUNE, 800], [T, 300], ["U2", 300]]), F)!;
    expect(t.oll).toEqual({ name: "OLL 27", waitMs: 800, afterTop: true });
    expect(t.pll.afterTop).toBeUndefined();
  });
  test("drawn as time: nothing is lost, and the named stops are where they were", () => {
    const moves = played([["U R U' R'", 0], [SUNE, 900], [T, 700], ["U2", 500]]);
    const t = readFlow(solvedBy(`U R U' R' ${SUNE} ${T} U2`), moves, F)!;
    const parts = flowParts(t, moves);
    expect(parts.map((p) => p.stage)).toEqual(["f2l", null, "oll", null, "pll", null, "auf"]);
    expect(parts.flatMap((p) => p.before ?? [])).toEqual(["oll", "pll"]);
    parts.slice(1).forEach((p, i) => expect(p.from).toBe(parts[i].to));
    expect(parts.at(-1)!.to).toBe(moves.at(-1)!.at - moves[0].at + 150);
  });
  test("nothing to do is no stop", () => {
    const t = readFlow(solvedBy(`R U R' ${SUNE}`), played([["R U R'", 0], [SUNE, 500]]), F)!;
    expect(t.pll).toEqual({ name: null, waitMs: null });
  });
  test("not solved: nothing to say", () => expect(readFlow(solvedBy(`R U R' ${SUNE}`), played([["R U R'", 0]]), F)).toBeNull());
  test("two algorithms for one OLL are seen", () => {
    const t = readFlow(solvedBy(`R U R' ${EDGES} ${SUNE} ${T}`), played([["R U R'", 0], [EDGES, 500], [SUNE, 700], [T, 500]]), F)!;
    expect(t.oll.twoSteps).toBe(true);
    expect(t.oll.waitMs).toBe(500);
    expect(t.pll.twoSteps).toBeUndefined();
  });
  test("two algorithms for one PLL as well", () => {
    const two = `${T} U M2 U' M U2 M' U' M2`;
    expect(readFlow(solvedBy(`R U R' ${SUNE} ${two}`), played([["R U R'", 0], [SUNE, 300], [two, 300]]), F)!.pll.twoSteps).toBe(true);
  });
  test("no bundled algorithm is taken for two", () => {
    const wrong: string[] = [];
    for (const kind of ["oll", "pll"] as const)
      for (const c of loadAlgGroup(kind))
        for (const v of c.algList) {
          const moves = toFaceTurns(v.alg.replace(/[()]/g, " ")).moves;
          const start = applyMoves(solvedState(), invert(moves));
          const names = moves.map(formatMove);
          if (inTwoSteps(kind, c.name, statesOf(start, names, FRAMES[0]), names.map((move, i) => ({ move, at: i * 150 })), FRAMES[0])) wrong.push(`${c.name}: ${v.alg}`);
        }
    expect(wrong).toEqual([]);
  });
  test("from which side it was done", () => {
    for (const front of FRAMES.filter((f) => f.face.D === "U")) expect(sideDoneFrom("oll", "OLL 33", cube("U R U R' U' R' F R F'", front), F)?.id).toBe(front.id);
    expect(sideDoneFrom("oll", "OLL 33", cube("R U R'"), F)).toBeNull();
  });
  test("…and that is the side its cue is for", () => {
    const left = FRAMES.find((f) => f.face.D === "U" && f.face.F === "R")!;
    const s = unreframe(applyMoves(solvedState(), invert(parseAlg("R U R' U' R' F R F'"))), left);
    const side = sideDoneFrom("oll", "OLL 33", cube("R U R' U' R' F R F'", left), F)!;
    expect(recognise("oll", viewOf(s, side))!.cue.says[0].text).toBe("The yellow edges on top are a line from left to right");
  });
});

describe("seeing", () => {
  const none = { mixedUp: [], looks: new Map<string, number>() };
  test("without data every case is asked alike", () => {
    const w = seeWeights("pll", none, []);
    expect(w.size).toBe(PLL_CASES.length);
    expect(new Set(w.values())).toEqual(new Set([1]));
    expect(seeWeights("oll", none, [], new Set(["OLL 1"])).size).toBe(OLL_CASES.length - 1);
  });
  test("mixed up, slow in solves, or missed here: more often", () => {
    const looks = new Map([["T", 500], ["Y", 500], ["Ja", 500], ["H", 500], ["V", 1500]]);
    const w = seeWeights("pll", { mixedUp: [{ was: "Ga", did: "Gc" }], looks }, [{ name: "F", passed: false, ms: 900 }]);
    for (const n of ["V", "Ga", "Gc", "F"]) expect(w.get(n)!).toBeGreaterThan(w.get("T")!);
  });
  test("a missed case is back after a few others, once", () => {
    const w = seeWeights("pll", none, []);
    const gone: { name: string; missed: boolean }[] = [{ name: "V", missed: true }];
    while (gone.length <= BACK_AFTER) {
      const name = nextToSee(w, gone, () => 0);
      expect(name).not.toBe("V");
      gone.push({ name, missed: false });
    }
    // (a turn of its own by chance is as good)
    expect(nextToSee(w, gone.map((g, i) => (i ? { name: `x${i}`, missed: false } : g)))).toBe("V");
  });
  test("never one of the last three", () => {
    const w = seeWeights("pll", none, []);
    for (let i = 0; i < 100; i++) expect(["T", "Y"]).not.toContain(nextToSee(w, [{ name: "T", missed: false }, { name: "Y", missed: false }]));
  });
  test("turning the top first hides no looking", () => {
    const m = (move: string, at: number) => ({ move, at });
    expect(seenAfter([m("R", 1500), m("U", 2600)], 1000, "U")).toBe(500);
    expect(seenAfter([m("U", 1200), m("R", 2200)], 1000, "U")).toBe(1200);
    expect(seenAfter([m("U", 1200), m("R", 1400)], 1000, "U")).toBe(200);
  });
});
