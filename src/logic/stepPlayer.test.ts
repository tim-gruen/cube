import { describe, expect, test } from "bun:test";
import { chunkAt, chunksOf, DEFAULT_PACE, isHalfTurn, nextBeat, PACES, playStart, readPace, turnMs } from "./stepPlayer";

const step = (from: number, to: number, label = `${from}-${to}`) => ({ from, to, label });

describe("chunks", () => {
  test("no steps: one chunk without a label", () => {
    expect(chunksOf(5)).toEqual([{ from: 0, to: 5, label: null }]);
    expect(chunksOf(5, [])).toEqual([{ from: 0, to: 5, label: null }]);
    expect(chunksOf(0, [step(0, 2)])).toEqual([]);
  });

  test("steps that cover the solution are kept as they are", () => {
    expect(chunksOf(5, [step(0, 2), step(2, 5)])).toEqual([step(0, 2), step(2, 5)]);
  });

  test("gaps, overlaps, bad ranges and wrong order: still every token once, in order", () => {
    const messy = [step(4, 99, "b"), step(1, 3, "a"), step(2, 4, "over"), step(5, 5, "empty"), step(-3, 0, "before")];
    const chunks = chunksOf(6, messy);
    expect(chunks.map((c) => c.label)).toEqual([null, "a", "over", "b"]);
    expect(chunks.flatMap((c) => Array.from({ length: c.to - c.from }, (_, i) => c.from + i))).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("the chunk of the move due", () => {
    const chunks = chunksOf(5, [step(0, 2), step(2, 5)]);
    expect([0, 1, 2, 4, 5].map((k) => chunkAt(chunks, k))).toEqual([0, 0, 1, 1, 1]);
    expect(chunkAt([], 0)).toBe(-1);
  });
});

describe("playing", () => {
  const run = (from: number, range: { from: number; to: number; loop: boolean }, beats: number) => {
    let at = playStart(from, range);
    const seen = [at];
    for (let i = 0; i < beats; i++) {
      const b = nextBeat(at, range);
      if (b.do === "stop") return [...seen, "stop"];
      at = b.do === "step" ? at + 1 : b.to;
      seen.push(at);
    }
    return seen;
  };

  test("goes on from where the cube is and stops at the end", () => {
    expect(run(2, { from: 0, to: 4, loop: false }, 10)).toEqual([2, 3, 4, "stop"]);
  });
  test("from the end: from the start again", () => {
    expect(run(4, { from: 0, to: 4, loop: false }, 2)).toEqual([0, 1, 2]);
  });
  test("one chunk: from its start, never past its end", () => {
    expect(run(0, { from: 2, to: 4, loop: false }, 10)).toEqual([2, 3, 4, "stop"]);
  });
  test("a loop shows the chunk done, then starts over", () => {
    expect(run(3, { from: 2, to: 4, loop: true }, 5)).toEqual([3, 4, 2, 3, 4, 2]);
  });
  test("nothing to play stops, looping or not", () => {
    expect(nextBeat(0, { from: 0, to: 0, loop: true })).toEqual({ do: "stop" });
  });
});

describe("pace", () => {
  test("only known paces are read back", () => {
    expect(readPace("1.5")).toBe(1.5);
    for (const bad of [null, "", "0", "-1", "abc", "99"]) expect(readPace(bad)).toBe(DEFAULT_PACE);
  });
  test("a half turn is one longer turn, and a stop is always left", () => {
    expect(["R2", "R2'", "M2", "R", "R'", "Rw"].map(isHalfTurn)).toEqual([true, true, true, false, false, false]);
    expect(turnMs("R2", 2)).toBeGreaterThan(turnMs("R", 2));
    for (const p of PACES) for (const t of ["R", "R2"]) expect(turnMs(t, p)).toBeLessThanOrEqual(p * 600);
  });
});
