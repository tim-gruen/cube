import "../testSetup";
import { describe, expect, it } from "bun:test";
import { resolveDrill } from "./insightDrill";
import { solves } from "../logic/insights/testFixtures";

const rec = solves.s13;

describe("resolveDrill", () => {
  it("a pair mistake trains that pair from the state it started in", () => {
    const d = resolveDrill({ type: "trainer", trainer: "f2l", stage: "f2l-2", slot: "FR" }, rec, rec.cfop, null)!;
    expect(d.label).toBe("Train · pair FR from here");
  });
  it("the pair choice trains the pairs still open, from where that pair started", () => {
    expect(resolveDrill({ type: "trainer", trainer: "f2l", stage: "f2l-2", slots: ["BL", "FR", "BR"] }, rec, rec.cfop, null)!.label).toBe("Train · F2L from here");
    expect(resolveDrill({ type: "trainer", trainer: "f2l", stage: "f2l-1", slots: ["FL", "FR", "BL", "BR"] }, rec, rec.cfop, null)!.label).toBe("Train · F2L from this cross");
  });
  it("an undo in F2L: redo this F2L; the stops before pairs: F2L from this cross", () => {
    expect(resolveDrill({ type: "trainer", trainer: "f2l", stage: "f2l-1", redo: true }, rec, rec.cfop, null)!.label).toBe("Train · redo this F2L");
    expect(resolveDrill({ type: "trainer", trainer: "f2l", stage: "f2l-1" }, rec, rec.cfop, null)!.label).toBe("Train · F2L from this cross");
  });
  it("the cross waits for its optimal length (disabled until the solver answers)", () => {
    const d = resolveDrill({ type: "trainer", trainer: "cross", stage: "cross" }, rec, rec.cfop, null)!;
    expect(d.disabled).toBe(true);
    expect(resolveDrill({ type: "trainer", trainer: "cross", stage: "cross" }, rec, rec.cfop, { v: 1, cross: { optimal: 6 } })!.disabled).toBe(false);
  });
  it("an unknown case or a missing stage is null", () => {
    expect(resolveDrill({ type: "drill", kind: "pll", name: "Zz" }, rec, rec.cfop, null)).toBeNull();
    expect(resolveDrill({ type: "trainer", trainer: "pll", stage: "pll", caseName: "V" }, rec, [], null)).toBeNull();
  });
});
