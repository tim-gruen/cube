import { describe, it, expect } from "bun:test";
import { computeStageBoundaries, startStateOf } from "./methodTracker";
import { cfopStageDetector } from "./cfopStages";
import { lblStageDetector } from "./lblStages";
import { rouxStageDetector } from "./rouxStages";
import { computeStageTimings } from "./stageTiming";

describe("stage details name the cross face and each slot's side faces", () => {
  it("CFOP on a solved cube: the cross on D (the orientation as held), then the four D-layer slots, each once", () => {
    const boundaries = computeStageBoundaries(cfopStageDetector, [], startStateOf(""));
    const detail = Object.fromEntries(boundaries.map((b) => [b.stage, b.detail]));
    expect(detail.cross).toBe("D");
    expect(new Set([detail["f2l-1"], detail["f2l-2"], detail["f2l-3"], detail["f2l-4"]])).toEqual(new Set(["FR", "FL", "BR", "BL"]));
    expect(detail.oll).toBeUndefined();
  });

  it("CFOP: an inserted pair records the slot it went into", () => {
    // The FR pair pulled out (R U R'), then put back (R U' R').
    const moves = ["R", "U'", "R'"].map((move, i) => ({ move, relativeMs: i * 100 }));
    const boundaries = computeStageBoundaries(cfopStageDetector, moves, startStateOf("R U R'"));
    const detail = Object.fromEntries(boundaries.map((b) => [b.stage, b.detail]));
    expect(detail.cross).toBe("D");
    expect(detail["f2l-4"]).toBe("FR");
    expect(boundaries.find((b) => b.stage === "f2l-4")!.moveIndex).toBe(2);
  });

  it("LBL records the same kind of details for corners and edges", () => {
    const boundaries = computeStageBoundaries(lblStageDetector, [], startStateOf(""));
    const detail = Object.fromEntries(boundaries.map((b) => [b.stage, b.detail]));
    expect(detail.cross).toBe("D");
    expect(detail["first-layer-1"]).toBe("FR");
    expect(new Set([1, 2, 3, 4].map((n) => detail[`second-layer-${n}`]))).toEqual(new Set(["FR", "FL", "BR", "BL"]));
  });

  it("Roux: fb/sb floor+wall, cmll the OTHER wall pair, lse the floor's opposite (identity grip: floor D, fb's wall L, sb's own NEW wall R, leaving cmll the F/B pair fb/sb never touched)", () => {
    const boundaries = computeStageBoundaries(rouxStageDetector, [], startStateOf(""));
    const detail = Object.fromEntries(boundaries.map((b) => [b.stage, b.detail]));
    expect(detail.fb).toBe("DL");
    expect(detail.sb).toBe("DR");
    expect(detail.cmll).toBe("FB");
    expect(detail.lse).toBe("D");
  });

  it("Roux: fb reports the block that actually completed — left block solved, right scrambled by R/U turns that never touch left's pieces", () => {
    const boundaries = computeStageBoundaries(rouxStageDetector, [], startStateOf("R U R' U' R U R' U'"));
    expect(boundaries.map((b) => [b.stage, b.detail])).toEqual([["fb", "DL"]]);
  });
});
