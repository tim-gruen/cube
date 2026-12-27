import { describe, expect, test } from "bun:test";
import "../../testSetup";
import { FRAMES, applyMoves, checks, formatMove, frameFor, invert, parseAlg, solvedState, toFaceTurns, transformMoves, unreframe, view } from "@wodzik/cubecore/core";
import { OLL_CASES, PLL_CASES, recognizePll } from "@wodzik/cubecore/cfop";
import { loadAlgGroup } from "../../services/algorithmStore";
import { recognise, viewOf } from "../recognition/cues";
import { edgeShape, flowCase, flowParts, flowPasses, gotSlower, inTwoSteps, cornersOf, pllFlowCase, readFlow, readPllFlow, seamOf, sideDoneFrom, statesOf } from "./flow";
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
  test("reads the stop before the OLL", () => {
    const t = readFlow(solvedBy(`U R U' R' ${SUNE} ${T}`), played([["U R U' R'", 0], [SUNE, 900]]), F)!;
    expect(t).toEqual({ pairTurns: 4, ollTurns: 11, oll: "OLL 27", edges: "all", waitMs: 900 });
    expect([flowPasses(t, 900), flowPasses(t, 899)]).toEqual([true, false]);
  });
  test("a stop after turning the top counts, and is told apart", () => {
    const t = readFlow(solvedBy(`R U R' U ${SUNE} ${T}`), played([["R U R'", 0], ["U", 200], [SUNE, 800]]), F)!;
    expect(t).toMatchObject({ oll: "OLL 27", waitMs: 800, afterTop: true });
  });
  test("the edges on top: none, a line, a corner or all", () => {
    const shape = (alg: string) => edgeShape(viewOf(solvedBy(alg), F));
    expect(shape(SUNE)).toBe("all");
    expect(shape(EDGES)).toBe("line");
    expect(shape("F U R U' R' F'")).toBe("corner");
    expect(shape("R U2 R2 F R F' U2 R' F R F'")).toBe("none");
    // for every case the same as the case table says, whichever side is in front
    for (const c of OLL_CASES) expect(new Set(["", "U", "U2", "U'"].map((u) => shape(`${u} ${c.alg}`))).size).toBe(1);
  });
  test("nothing to do is no stop, and no failure", () => {
    const t = readFlow(solvedBy(`R U R' ${T}`), played([["R U R'", 0]]), F)!;
    expect(t).toMatchObject({ oll: null, waitMs: null });
    expect(flowPasses(t, 100)).toBe(true);
  });
  test("not there yet: nothing to say", () => expect(readFlow(solvedBy(`R U R' ${SUNE}`), played([["R U R'", 0]]), F)).toBeNull());
  test("drawn as time: nothing is lost, and the stop is where it was", () => {
    const moves = played([["U R U' R'", 0], [SUNE, 900]]);
    const parts = flowParts(seamOf(readFlow(solvedBy(`U R U' R' ${SUNE}`), moves, F)!), moves);
    expect(parts.map((p) => [p.stage, !!p.theStop])).toEqual([["f2l", false], [null, true], ["oll", false]]);
    parts.slice(1).forEach((p, i) => expect(p.from).toBe(parts[i].to));
    expect(parts.at(-1)!.to).toBe(moves.at(-1)!.at - moves[0].at + 150);
  });
  test("from the OLL into the PLL: the stop between them, the last turn of the cube is no part of it", () => {
    const start = solvedBy(`${SUNE} U ${T} U2`);
    const t = readPllFlow(start, played([[SUNE, 0], ["U", 200], [T, 900], ["U2", 700]]), F)!;
    expect(t).toEqual({ ollTurns: 7, pllTurns: 22, oll: "OLL 27", pll: "T", waitMs: 900, afterTop: true });
    expect(readPllFlow(start, played([[SUNE, 0], ["U", 300], [T, 150]]), F)).toMatchObject({ pll: "T", waitMs: 300 });
    expect(readPllFlow(solvedBy(SUNE), played([[SUNE, 0]]), F)).toMatchObject({ pll: null, waitMs: null });
    expect(readPllFlow(start, played([[SUNE, 0]]), F)).toBeNull();
    const parts = flowParts(seamOf(t), played([[SUNE, 0], ["U", 200], [T, 900], ["U2", 700]]));
    expect(parts.filter((p) => p.theStop)).toHaveLength(1);
    expect(parts.filter((p) => p.stage).map((p) => p.stage)).toEqual(["oll", "pll", "pll", "pll"]);
  });
  test("its cases, and which corners each PLL has", () => {
    for (let i = 0; i < 60; i++) {
      const s = view(pllFlowCase(F), F);
      expect(checks.f2lSolved(s) && !checks.topOriented(s)).toBe(true);
    }
    // equal corner stickers on a side: on all four, on one, on none
    for (const c of PLL_CASES) {
      const s = viewOf(solvedBy(c.alg), F);
      const sides = [0, 1, 2, 3].map((k) => { const v = k ? viewOf(solvedBy(`${["", "U", "U2", "U'"][k]} ${c.alg}`), F) : s; return v.stickers[9] === v.stickers[11]; });
      expect(`${c.id} ${sides.filter(Boolean).length}`).toBe(`${c.id} ${{ right: 4, neighbours: 1, diagonal: 0 }[cornersOf(c.id)]}`);
    }
  });
  test("two algorithms for one OLL are seen", () => {
    const t = readFlow(solvedBy(`R U R' ${EDGES} ${SUNE} ${T}`), played([["R U R'", 0], [EDGES, 500], [SUNE, 700]]), F)!;
    expect(t).toMatchObject({ twoSteps: true, waitMs: 500 });
  });
  test("two algorithms for one PLL as well", () => {
    const two = `${T} U M2 U' M U2 M' U' M2`;
    const start = solvedBy(two);
    const moves = played([[two, 0]]);
    expect(inTwoSteps("pll", recognizePll(view(start, F))!.id, statesOf(start, moves.map((m) => m.move), F), moves, F)).toBe(true);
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
    expect(recognise("oll", viewOf(s, side))!.cue.says[0].text).toBe("Yellow line, left to right");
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

test("the part before got slower: only a clear difference, not one wild try or a wavering", () => {
  const ten = (ms: number, wave: number) => Array.from({ length: 10 }, (_, i) => ms + (i % 2 ? wave : -wave));
  expect(gotSlower([...ten(200, 30), ...ten(280, 30)])).toBe(true);
  expect(gotSlower([...ten(200, 90), ...ten(240, 90)])).toBe(false);
  expect(gotSlower([...ten(200, 30), ...ten(200, 30).slice(1), 2000])).toBe(false);
  expect(gotSlower([...ten(280, 30), ...ten(200, 30)])).toBe(false);
  expect(gotSlower(ten(200, 30))).toBe(false);
});
