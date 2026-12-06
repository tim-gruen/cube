import { describe, expect, it } from "bun:test";
import { nearestTurn, stepTurn, stopOfRaw, turnStops } from "./turnSnap";
import { plainTokens, playbackItems } from "./solveRotations";

const moves = (s: string, times: number[]) => s.split(" ").map((move, i) => ({ move, timestamp: 1000 + times[i], relativeMs: times[i], phase: "active" as const }));

describe("nearestTurn", () => {
  it("picks the nearest time, the earlier on a tie", () => {
    const times = [0, 300, 450, 2000];
    expect(nearestTurn(-50, times)).toBe(0);
    expect(nearestTurn(200, times)).toBe(1);
    expect(nearestTurn(375, times)).toBe(1);
    expect(nearestTurn(376, times)).toBe(2);
    expect(nearestTurn(1300, times)).toBe(3);
    expect(nearestTurn(99999, times)).toBe(3);
  });
  it("has no answer without times", () => {
    expect(nearestTurn(10, [])).toBe(-1);
  });
});

describe("stepTurn", () => {
  const times = [0, 300, 450, 2000];
  it("steps to the next / previous stop", () => {
    expect(stepTurn(300, times, 1)).toBe(2);
    expect(stepTurn(300, times, -1)).toBe(0);
    expect(stepTurn(1000, times, 1)).toBe(3); // from inside a pause
    expect(stepTurn(1000, times, -1)).toBe(2);
  });
  it("−1 past either end", () => {
    expect(stepTurn(2000, times, 1)).toBe(-1);
    expect(stepTurn(0, times, -1)).toBe(-1);
  });
});

describe("turnStops", () => {
  it("one stop per shown move: a merged run is one, done at its last raw move; the start first", () => {
    const record = { moves: moves("R U U F", [100, 400, 520, 900]) };
    const stops = turnStops(playbackItems(plainTokens(record)), (i) => record.moves[i]?.relativeMs);
    expect(stops.map((s) => [s.label, s.ms, s.playerMs, s.first, s.last])).toEqual([
      ["", 0, 0, -1, -1],
      ["R", 100, 100, 0, 0],
      ["U2", 520, 400, 1, 2],
      ["F", 900, 900, 3, 3],
    ]);
    // a click in the middle of the U U run lands after the U2
    const k = nearestTurn(470, stops.map((s) => s.ms));
    expect(stops[k].label).toBe("U2");
  });

  it("finds the stop of a raw move", () => {
    const record = { moves: moves("R U U F", [100, 400, 520, 900]) };
    const stops = turnStops(playbackItems(plainTokens(record)), (i) => record.moves[i]?.relativeMs);
    expect(stopOfRaw(stops, -1)).toBe(0);
    expect(stopOfRaw(stops, 0)).toBe(1);
    expect(stopOfRaw(stops, 1)).toBe(2);
    expect(stopOfRaw(stops, 2)).toBe(2);
    expect(stopOfRaw(stops, 3)).toBe(3);
  });
});
