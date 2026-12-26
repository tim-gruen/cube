import { describe, expect, test } from "bun:test";
import { type Frame, applyMoves, formatMove, frameFor, isSolved, parseAlg, solvedState, toFaceTurns, transformMoves, view, checks, invert, unreframe } from "@wodzik/cubecore/core";
import { PLL_CASES, recognizeOll, recognizePll } from "@wodzik/cubecore/cfop";
import type { TrainerAttempt } from "../../types/trainer";
import { algorithmDone, alikeCase, alikeSets, defaultSets } from "./alikes";
import { FLOW_MS, inOneGo, lastTurnOf, pllWithLastTurn } from "./lastTurn";
import { alikeTries, lastTurnTries, partTries } from "./tries";

const F = frameFor("U", "F");
const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
const reported = (alg: string, frame: Frame) => transformMoves(toFaceTurns(alg).moves, frame).map(formatMove);
/** T perm, then `end`; `wait` before each of `end`'s turns. */
const run = (last: string, end: string, wait: number) => {
  const start = unreframe(applyMoves(solvedState(), invert(parseAlg(`${T} ${last}`))), F);
  let at = 0;
  const body = reported(T, F).map((move) => ({ move, at: (at += 100) }));
  const tail = end ? reported(end, F).map((move, i) => ({ move, at: (at += i === 0 ? wait : 120) })) : [];
  return lastTurnOf(start, [...body, ...tail], F);
};

describe("the last turn", () => {
  test("in one go", () => {
    const t = run("U", "U", 150)!;
    expect(t).toEqual({ turn: "U", waitMs: 150, corrected: false });
    expect(inOneGo(t)).toBe(true);
  });
  test("a wait", () => expect(inOneGo(run("U'", "U'", FLOW_MS + 1)!)).toBe(false));
  test("a half turn either way, as two quarters", () => {
    expect(run("U2", "U U", 100)).toEqual({ turn: "U2", waitMs: 100, corrected: false });
    expect(run("U2", "U' U'", 100)).toEqual({ turn: "U2", waitMs: 100, corrected: false });
  });
  test("the wrong way first", () => {
    const t = run("U", "U' U U", 100)!;
    expect(t.turn).toBe("U");
    expect(t.corrected).toBe(true);
    expect(inOneGo(t)).toBe(false);
    expect(run("U", "U U U'", 100)!.corrected).toBe(true);
  });
  test("three quarters for one is a correction", () => expect(run("U", "U' U' U'", 100)!.corrected).toBe(true));
  test("none to do", () => expect(run("", "", 0)).toEqual({ turn: "", waitMs: null, corrected: false }));
  test("not solved: nothing to say", () => expect(run("U", "U'", 100)).toBeNull());
  test("every case can be done and is a PLL", () => {
    for (let i = 0; i < 60; i++) {
      const c = pllWithLastTurn(F);
      expect(recognizePll(view(c.state, F))?.id).toBe(c.name);
      expect(isSolved(c.state)).toBe(false);
    }
    expect(pllWithLastTurn(F, ["Ja"]).name).toBe("Ja");
  });
});

describe("look-alikes", () => {
  const none = { mixedUp: [], looks: new Map<string, number>() };
  test("every OLL pair is a pair of real cases, none twice", () => {
    const names = defaultSets("oll").flat();
    expect(new Set(names).size).toBe(names.length);
    expect(defaultSets("oll").some((s) => s.includes("OLL 26") && s.includes("OLL 27"))).toBe(true);
    expect(defaultSets("oll").every((s) => s.length === 2)).toBe(true);
  });
  test("without data: the usual sets", () => {
    const sets = alikeSets("pll", none);
    expect(sets[0]).toEqual({ names: ["Ja", "Jb"], why: { by: "usual" } });
    expect(sets).toHaveLength(6);
  });
  test("mixed up twice comes first, once does not count", () => {
    const sets = alikeSets("pll", { ...none, mixedUp: [{ was: "Ga", did: "Gc" }, { was: "Gc", did: "Ga" }, { was: "Ra", did: "Rb" }] });
    expect(sets[0]).toEqual({ names: ["Ga", "Gb", "Gc", "Gd"], why: { by: "mixed-up", times: 2 } });
    expect(sets[1].why.by).toBe("usual");
    expect(sets).toHaveLength(6);
  });
  test("a pair of one's own", () => {
    const sets = alikeSets("pll", { ...none, mixedUp: [{ was: "T", did: "F" }, { was: "T", did: "F" }] });
    expect(sets[0].names).toEqual(["F", "T"]);
    expect(sets).toHaveLength(7);
  });
  test("slow to see", () => {
    const looks = new Map([["T", 800], ["Y", 800], ["Ja", 800], ["Jb", 850], ["Ra", 1600], ["H", 700]]);
    expect(alikeSets("pll", { mixedUp: [], looks })[0]).toEqual({ names: ["Ra", "Rb"], why: { by: "slow", name: "Ra", ms: 1600, usual: 800 } });
  });
  test("cases come as named", () => {
    for (let i = 0; i < 40; i++) {
      const p = alikeCase("pll", ["Ga", "Gc"], F);
      expect(["Ga", "Gc"]).toContain(p.name);
      expect(recognizePll(view(p.state, F))?.id).toBe(p.name);
      const o = alikeCase("oll", ["OLL 26", "OLL 27"], F);
      expect(recognizeOll(view(o.state, F))?.id).toBe(o.name);
      expect(checks.f2lSolved(view(o.state, F))).toBe(true);
    }
  });
  test("whose algorithm it was", () => {
    for (const c of PLL_CASES) expect(algorithmDone("pll", reported(`U ${c.alg} U2`, F), F)).toBe(c.id);
    expect(algorithmDone("oll", reported("R U R' U R U2 R'", F), F)).toBe("OLL 27");
    expect(algorithmDone("pll", reported("R U R'", F), F)).toBeNull();
    expect(algorithmDone("pll", [], F)).toBeNull();
  });
});

test("tries are counted once, repeats not", () => {
  const a = (over: object) => ({ endedAt: 10, type: "last-turn", passed: true, ...over }) as TrainerAttempt;
  expect(lastTurnTries([a({}), a({ passed: false }), a({ endedAt: 4 }), a({ type: "pll" })], 5)).toEqual({ done: 2, passed: 1 });
  const alike = (over: object) => a({ type: "ll-alike", slot: "pll", caseName: "Ja", ...over });
  expect(alikeTries([alike({}), alike({ retry: true }), alike({ slot: "oll" }), alike({ caseName: "Ra" })], 5, "pll", ["Ja", "Jb"])).toEqual({ done: 1, passed: 1 });
  expect(partTries([a({ type: "alg-part", slot: "pll", caseName: "T" }), a({ type: "alg-part", slot: "pll", caseName: "Y" })], 5, "pll", "T")).toEqual({ done: 1, passed: 1 });
});
