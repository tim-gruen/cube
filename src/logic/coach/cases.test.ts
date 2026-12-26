import { describe, expect, it } from "bun:test";
import { caseInfo, casesOf, meanLength } from "./cases";

const total = (k: "oll" | "pll") => casesOf(k).reduce((a, c) => a + c.chance!, 0);

describe("case chances", () => {
  it("OLL: all but the skip (1 in 216); PLL: all but the skip (1 in 72)", () => {
    expect(casesOf("oll")).toHaveLength(57);
    expect(total("oll")).toBeCloseTo(215 / 216, 9);
    expect(casesOf("pll")).toHaveLength(21);
    expect(total("pll")).toBeCloseTo(71 / 72, 9);
  });
  it("the known ones", () => {
    expect(caseInfo("oll", "OLL 27")!.chance).toBeCloseTo(1 / 54, 9);
    expect(caseInfo("oll", "OLL 21")!.chance).toBeCloseTo(1 / 108, 9);
    expect(caseInfo("oll", "OLL 20")!.chance).toBeCloseTo(1 / 216, 9);
    for (const [name, one] of [["T", 18], ["Ga", 18], ["E", 36], ["Z", 36], ["H", 72], ["Na", 72]] as const) expect(caseInfo("pll", name)!.chance).toBeCloseTo(1 / one, 9);
  });
  it("lengths are those of real algorithms", () => {
    expect(meanLength("oll")).toBeGreaterThan(8);
    expect(meanLength("oll")).toBeLessThan(13);
    expect(caseInfo("f2l", "F2L 1")!.length).toBeGreaterThan(2);
  });
});
