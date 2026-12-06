import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { defaultCrossColours } from "./crossColours";

const solve = (face: string, endedAt = 1, method: "CFOP" | "Roux" = "CFOP") => ({ method, endedAt, cfop: [{ stage: "cross", moveIndex: 3, timestampMs: 500, detail: face }] });

describe("defaultCrossColours", () => {
  it("only U → white", () => expect(defaultCrossColours([solve("U"), solve("U")])).toBe("white"));
  it("U and D → whiteYellow", () => expect(defaultCrossColours([solve("U"), solve("D")])).toBe("whiteYellow"));
  it("any other face → all", () => expect(defaultCrossColours([solve("U"), solve("F")])).toBe("all"));
  it("none → all", () => expect(defaultCrossColours([])).toBe("all"));
  it("only CFOP solves count", () => expect(defaultCrossColours([solve("U"), solve("F", 2, "Roux")])).toBe("white"));
});
