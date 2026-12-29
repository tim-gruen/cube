import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import "../testSetup";
import { heldSolveOf } from "../testing/heldSolve";
import type { AlgorithmCase } from "../types/algorithm";
import { solveRecords } from "./db";
import { getSubgroupCases } from "./algGroupRegistry";
import { loadAlgGroup, recordAttempt, updateCase } from "./algorithmStore";
import { caseInSet, readMyAlgs, setChoosing, useWhatSolvesShow } from "./myAlgs";
import { saveSolve } from "./solveStore";

const CROSS = "F R' D2 L";
const PAIRS = ["U R U' R'", "U' L' U L", "U L U' L'", "U' R' U R"];
const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
/** In the set, but not its default. */
const other = () => loadAlgGroup("oll").find((c) => c.name === "OLL 27")!.algList.find((v) => !v.isDefault && !/[a-z]/.test(v.alg.replace(/[xyz']/g, "")))!;
/** Solves the case and is in no set. */
const OWN = "R D2 R' U2 R U R' U R D2 U2 R'";
/** (What a solve says is kept by its id: other turns, another id.) */
const solve = (id: string, oll: string, day: number) => saveSolve(heldSolveOf(id + oll, [CROSS, ...PAIRS, oll, T], { endedAt: 1_760_000_000_000 + day * 86_400_000 }));
const kase = (): AlgorithmCase => loadAlgGroup("oll").find((c) => c.name === "OLL 27")!;
const chosen = () => kase().algList.find((v) => v.isDefault)!;
const stored = () => JSON.stringify(Object.keys(localStorage).filter((k) => k.startsWith("alg_")).sort().map((k) => [k, localStorage.getItem(k)]));

const empty = async () => {
  await solveRecords.clear();
  localStorage.clear();
};
beforeEach(empty);
afterAll(empty);

describe("what the solves show is chosen in the set", () => {
  it("one the set has", async () => {
    const alg = other();
    solve("a", alg.alg, 1);
    await readMyAlgs();
    expect(chosen().id).not.toBe(alg.id);
    solve("b", alg.alg, 2);
    const { cases } = await readMyAlgs();
    expect(cases.get("oll|OLL 27")?.confidence).toBe("sure");
    expect(chosen().alg).toBe(cases.get("oll|OLL 27")!.chosen!.alg);
    expect(kase().byHand).toBeUndefined();
  });

  it("again and again changes nothing, and neither does the order", async () => {
    for (const d of [1, 2, 3]) solve(`a${d}`, other().alg, d);
    await readMyAlgs();
    const first = stored();
    await readMyAlgs();
    expect(stored()).toBe(first);
    await solveRecords.clear();
    localStorage.clear();
    for (const d of [3, 1, 2]) solve(`a${d}`, other().alg, d);
    await readMyAlgs();
    expect(stored()).toBe(first);
  });

  it("a choice by hand stays, also one of the bundled default, until it is given up", async () => {
    const bundled = chosen().id;
    const c = kase();
    updateCase("oll", { ...c, byHand: true });
    const alg = other();
    for (const d of [1, 2, 3]) solve(`a${d}`, alg.alg, d);
    const { cases } = await readMyAlgs();
    expect(chosen().id).toBe(bundled);
    expect(kase().byHand).toBe(true);
    // a drill try writes the set again
    recordAttempt("oll", "OLL 27", bundled, { time: 1, hadErrors: false });
    expect(kase().byHand).toBe(true);
    useWhatSolvesShow(cases.get("oll|OLL 27")!);
    expect(chosen().id).not.toBe(bundled);
    expect(kase().algList.find((v) => v.id === bundled)!.times).toHaveLength(1);
  });

  it("a pair in the set of the slot as it was held", async () => {
    for (const d of [1, 2, 3]) solve(`a${d}`, "R U R' U R U2 R'", d);
    const { cases } = await readMyAlgs();
    const pair = [...cases.values()].find((c) => c.slot === "BL")!;
    expect(pair.chosen).toBeTruthy();
    expect(getSubgroupCases("f2l", "back-left").some((c) => c.name === pair.name)).toBe(true);
    expect(caseInSet(pair)!.algList.find((v) => v.isDefault)!.alg).toBe(pair.chosen!.alg);
  });
});

describe("one the set does not have", () => {
  const add = async () => {
    for (const d of [1, 2, 3]) solve(`a${d}`, OWN, d);
    return readMyAlgs();
  };
  it("is added to the case, nothing goes", async () => {
    const before = kase().algList.map((v) => v.id);
    await add();
    expect(chosen()).toMatchObject({ alg: OWN, name: "From your solves" });
    expect(kase().algList.map((v) => v.id)).toEqual([...before, chosen().id]);
  });
  it("is found again after it was added", async () => {
    await add();
    const first = stored();
    solve("b", OWN, 9);
    await readMyAlgs();
    expect(stored()).toBe(first);
  });
  it("turned off, the set is as it was; what was drilled stays", async () => {
    const before = kase();
    await add();
    setChoosing(false);
    expect(kase()).toEqual(before);
    solve("b", OWN, 9);
    await readMyAlgs();
    expect(kase()).toEqual(before);
    setChoosing(true);
    expect(chosen().alg).toBe(OWN);
    recordAttempt("oll", "OLL 27", chosen().id, { time: 1, hadErrors: false });
    setChoosing(false);
    expect(chosen().id).toBe(before.algList.find((v) => v.isDefault)!.id);
    expect(kase().algList).toHaveLength(before.algList.length + 1);
  });
});

describe("by hand and by itself", () => {
  it("an algorithm the app added and the user rewrote is the user's, also when the switch goes off", async () => {
    for (const d of [1, 2, 3]) solve(`a${d}`, OWN, d);
    await readMyAlgs();
    const mine = `${OWN} U`;
    updateCase("oll", { ...kase(), algList: kase().algList.map((v) => (v.isDefault ? { ...v, alg: mine } : v)) });
    expect(chosen().alg).toBe(mine);
    await readMyAlgs();
    setChoosing(false);
    expect(chosen().alg).toBe(mine);
    expect(kase().algList.filter((v) => v.alg === mine)).toHaveLength(1);
  });
  it("a choice whose algorithm is gone from the set does not stand in the way", async () => {
    localStorage.setItem("alg_group_oll", JSON.stringify({ v: 2, defaults: { "OLL 27": "b-gone" } }));
    for (const d of [1, 2]) solve(`a${d}`, other().alg, d);
    const { cases } = await readMyAlgs();
    expect(chosen().alg).toBe(cases.get("oll|OLL 27")!.chosen!.alg);
  });
  it("'Use this one' does it with the switch off as well", async () => {
    for (const d of [1, 2, 3]) solve(`a${d}`, OWN, d);
    const { cases } = await readMyAlgs();
    setChoosing(false);
    expect(chosen().alg).not.toBe(OWN);
    useWhatSolvesShow(cases.get("oll|OLL 27")!);
    expect(chosen().alg).toBe(OWN);
    expect(kase().byHand).toBe(true);
  });
  it("what was chosen on the way leaves nothing behind: two computers end the same", async () => {
    for (const d of [1, 2, 3]) solve(`a${d}`, OWN, d);
    await readMyAlgs();
    for (const d of [4, 5, 6, 7]) solve(`a${d}`, other().alg, d);
    await readMyAlgs();
    const first = stored();
    localStorage.clear();
    await readMyAlgs();
    expect(stored()).toBe(first);
  });
  it("solves that are gone take their choice with them; no solves at all change nothing", async () => {
    for (const d of [1, 2]) solve(`a${d}`, other().alg, d);
    await readMyAlgs();
    const auto = stored();
    await solveRecords.clear();
    await readMyAlgs();
    expect(stored()).toBe(auto);
    solve("z", "F R U R' U' F'", 1);
    await readMyAlgs();
    expect(kase().auto).toBeUndefined();
  });
});

it("what they cost: read with the solves, the case with a mistake among them", async () => {
  for (const d of [1, 2, 3, 4, 5]) solve(`a${d}`, other().alg, d);
  const { costs, costsDone } = await readMyAlgs({ withCosts: true });
  expect(costsDone).toBe(5);
  expect(costs!.get("oll|OLL 27")).toMatchObject({ n: 5, timed: 5, failures: 0, most: null });
  expect(costs!.get("pll|T")).toMatchObject({ n: 5 });
});
