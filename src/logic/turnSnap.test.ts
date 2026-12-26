import { describe, expect, it } from "bun:test";
import { stopOfRaw, turnStops } from "./turnSnap";
import { plainTokens, playbackItems } from "./solveRotations";

const moves = (s: string, times: number[]) => s.split(" ").map((move, i) => ({ move, timestamp: 1000 + times[i], relativeMs: times[i], phase: "active" as const }));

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
