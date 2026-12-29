import { describe, expect, it } from "bun:test";
import "../../testSetup";
import { type DatedUse, learn, learnCase, solvesCase } from "./learn";
import { keyOfAlg } from "./turns";

const SUNE = "R U R' U R U2 R'";
const LONG = "R U2 R' U' R U' R'"; // another case, only its turns count here
let n = 0;
const use = (alg: string, over: Partial<DatedUse> = {}): DatedUse => ({ kind: "oll", name: "OLL 27", key: keyOfAlg(alg, over.slot)!, held: alg, at: ++n, solve: `s${n}`, ...over });
const listed = [{ id: "sune", alg: SUNE }, { id: "other", alg: "L' U2 L U L' U L" }];
const pair = (alg: string, over: Partial<DatedUse> = {}) => use(alg, { kind: "f2l", name: "F2L 4", slot: "FR", ...over });
const pairs = [{ id: "a", alg: "R U R'" }, { id: "b", alg: "y' f R f' y" }];

describe("a last layer algorithm", () => {
  it("once is no habit, twice of the set's is", () => {
    const once = learnCase("x", [use(SUNE)], listed);
    expect(once).toMatchObject({ confidence: "once", chosen: null, seen: 1 });
    expect(once.main?.listed).toBe("sune");
    expect(learnCase("x", [use(SUNE), use(SUNE)], listed)).toMatchObject({ confidence: "sure", chosen: { listed: "sune", uses: 2, share: 1 } });
  });
  it("one that is not in the set takes three clean times, and is written as it was held", () => {
    const three = [use(SUNE), use(SUNE), use(SUNE)];
    expect(learnCase("x", three.slice(0, 2), []).chosen).toBeNull();
    expect(learnCase("x", three, []).chosen).toMatchObject({ alg: SUNE, uses: 3 });
    expect(learnCase("x", three, []).chosen!.listed).toBeUndefined();
    expect(learnCase("x", three.map((u, i) => (i ? u : { ...u, slip: true as const })), []).chosen).toBeNull();
  });
  it("a mess is no algorithm, and does not stand in the way of one", () => {
    const c = learnCase("x", [use(SUNE), use("F R U R' U' F' U F R U R' U' F'"), use(SUNE)], listed);
    expect(c).toMatchObject({ messy: 1, confidence: "sure" });
    expect(c.ways).toHaveLength(1);
  });
  it("two in a row are shown, never chosen", () => {
    const c = learnCase("x", [1, 2, 3, 4].map(() => use(SUNE, { two: true })), []);
    expect(c.main?.two).toBe(true);
    expect(c.chosen).toBeNull();
  });
  it("what does not solve the case is not written down", () => {
    expect(learnCase("x", [1, 2, 3].map(() => use(LONG)), []).ways).toHaveLength(0);
  });
  it("without a gyroscope it is still written, from the easiest side", () => {
    const c = learnCase("x", [1, 2, 3].map(() => use(SUNE, { held: undefined })), []);
    expect(keyOfAlg(c.chosen!.alg)).toBe(keyOfAlg(SUNE)!);
  });
});

describe("a change of habit", () => {
  const anti = "L' U2 L U L' U L";
  const as = (alg: string) => use(alg, { name: "OLL 26" });
  const set = [{ id: "l", alg: anti }, { id: "r", alg: LONG }];
  it("one day of another one changes nothing, most of the last ones does", () => {
    const old = [1, 2, 3, 4, 5].map(() => as(anti));
    expect(learnCase("x", [...old, as(LONG)], set).chosen?.listed).toBe("l");
    expect(learnCase("x", [...old, ...[1, 2, 3, 4].map(() => as(LONG))], set).chosen?.listed).toBe("r");
  });
  it("the order they came in does not matter", () => {
    const us = [...[1, 2, 3].map(() => as(anti)), ...[1, 2, 3, 4].map(() => as(LONG)), as(anti)];
    expect(learnCase("x", [...us].reverse(), set)).toEqual(learnCase("x", us, set));
  });
});

describe("a pair", () => {
  it("takes three times", () => {
    expect(learnCase("x", [pair("R U R'"), pair("R U R'")], pairs)).toMatchObject({ confidence: "few", chosen: null });
    expect(learnCase("x", [1, 2, 3].map(() => pair("R U R'")), pairs)).toMatchObject({ confidence: "sure", chosen: { listed: "a" } });
  });
  it("found on the spot each time has no fixed way", () => {
    const c = learnCase("x", [pair("R U R'"), pair("R U2 R' U' R U' R' U2 R U2 R'"), pair("F U R U' R' F'"), pair("R U R'")], pairs);
    expect(c).toMatchObject({ confidence: "varies", chosen: null, messy: 2 });
  });
  it("is written the way it is held", () => {
    expect(learnCase("x", [1, 2, 3].map(() => pair("y' f R f'")), pairs).chosen?.listed).toBe("b");
  });
  it("with the help of another slot is not chosen", () => {
    const c = learnCase("x", [1, 2, 3, 4].map(() => pair("L U L' U' R U R'")), pairs);
    expect(c.main?.open).toBe(true);
    expect(c.chosen).toBeNull();
  });
  it("each slot is by itself; one whose slot is not known is left out", () => {
    const all = learn([pair("R U R'"), pair("L U L'", { slot: "BL" }), pair("R U R'", { slot: undefined })], () => pairs);
    expect([...all.keys()].sort()).toEqual(["f2l|F2L 4|BL", "f2l|F2L 4|FR"]);
  });
});

it("solvesCase does it on a cube", () => {
  expect(solvesCase(SUNE, { kind: "oll", name: "OLL 27" })).toBe("yes");
  expect(solvesCase(SUNE, { kind: "oll", name: "OLL 26" })).toBe("no");
  expect(solvesCase("R U R' U' R' F R2 U' R' U' R U R' F'", { kind: "pll", name: "T" })).toBe("yes");
  expect(solvesCase("R U R'", { kind: "f2l", name: "F2L 4", slot: "FR" })).toBe("yes");
  expect(solvesCase("L U L' R U R'", { kind: "f2l", name: "F2L 4", slot: "FR" })).toBe("open");
});

describe("what went wrong and was put right", () => {
  it("is no algorithm of theirs, however often it came the same way", () => {
    const c = learnCase("x", [1, 2, 3, 4].map(() => use(SUNE, { wrong: true })), []);
    expect(c).toMatchObject({ ways: [], main: null, chosen: null, wrong: 4, messy: 0 });
  });
  it("one the set has is that one, also if it is made of two", () => {
    expect(learnCase("x", [use(SUNE, { wrong: true }), use(SUNE, { wrong: true })], listed)).toMatchObject({ confidence: "sure", wrong: 0 });
  });
  it("two steps in a case they know in one are a mistake as well", () => {
    const c = learnCase("x", [use("L' U2 L U L' U L"), use("L' U2 L U L' U L"), use(SUNE, { two: true }), use(SUNE, { two: true })], [listed[1]]);
    expect(c.ways.map((w) => w.listed)).toEqual(["other"]);
    expect(c.wrong).toBe(2);
  });
});
