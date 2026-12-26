import { describe, expect, test } from "bun:test";
import { IDENTITY_FRAME, solvedState } from "@wodzik/cubecore/core";
import { sequenceProgress } from "../cubecoreSequence";
import { FULL_LENGTH, SLIP_MS, STILL_MS, TAKE_BACK_MS, afterSlip, anewIsShorter, quartersBack, untilStill } from "./scrambling";

describe("wrong turns in a scramble", () => {
  const SHORT = "R U F L D B R U F L";
  const LONG = `${SHORT} D B R U F L D B R U`;
  const anew = (scramble: string, turned: string, length?: number) => anewIsShorter(sequenceProgress(scramble, { start: solvedState(), frame: IDENTITY_FRAME }, turned.split(" "))!, length);

  test("a slip is taken back", () => {
    expect(anew(SHORT, "B")).toBe(false);
    expect(anew(SHORT, "R U B L U R")).toBe(false); // four
  });
  test("five wrong ones near the start: a new one is shorter", () => {
    expect(anew(SHORT, "B L U R F")).toBe(true);
    expect(anew(SHORT, "R U F L B U R F U")).toBe(true);
    expect(anew(LONG, "R U B L U R F")).toBe(true);
  });
  test("a short way to one exact cube is worth more: a new one has 20 turns", () => {
    expect(anew(SHORT, "B L U R F", FULL_LENGTH)).toBe(false);
    expect(anew(SHORT, "B L U R F D B L U R F", FULL_LENGTH)).toBe(true);
  });
  test("near the end the way back is the shorter one", () => {
    expect(anew(SHORT, "R U F L D B R U B D L F R")).toBe(false);
    expect(anew(SHORT, "R U F L D R F U L F")).toBe(false); // five right, five wrong: the same
  });
  test("every turn that puts it right makes the way back shorter, half of a half turn too", () => {
    const back = (turned: string) => quartersBack(sequenceProgress(SHORT, { start: solvedState(), frame: IDENTITY_FRAME }, turned.split(" "))!.undo);
    expect([back("B L L"), back("B L L L'"), back("B L L L' L'"), back("B L L L' L' B'")]).toEqual([3, 2, 1, 0]);
  });
  test("while they are taken back, the way back becomes the shorter one again", () => {
    expect(anew(SHORT, "B L U R F F'")).toBe(false);
  });
});

describe("hands still", () => {
  test("a turn on the way starts the wait again", async () => {
    const start = performance.now();
    let last = start;
    setTimeout(() => (last = performance.now()), 200);
    await untilStill(() => last, () => false);
    expect(performance.now() - start).toBeGreaterThanOrEqual(200 + STILL_MS - 20);
  });
  test("nobody waits any more", async () => {
    const start = performance.now();
    await untilStill(() => performance.now(), () => performance.now() - start > 100);
    expect(performance.now() - start).toBeLessThan(2000);
  });
  test("still already: at once", async () => {
    const start = performance.now();
    await untilStill(() => -Infinity, () => false);
    expect(performance.now() - start).toBeLessThan(STILL_MS);
  });
});

describe("one turn too many at the end of a scramble", () => {
  const after = (moves: string, times: number[], scrambled = 0) =>
    afterSlip(moves.split(" ").map((move, i) => ({ move, timestamp: times[i] })), scrambled)?.map((m) => m.move).join(" ") ?? null;

  test("taken back straight away it is no start", () => {
    expect(after("R R'", [300, 700])).toBe("");
    expect(after("R' R", [SLIP_MS, SLIP_MS + TAKE_BACK_MS])).toBe("");
    expect(after("R R' F", [300, 700, 701])).toBe("F");
  });
  test("a start is one: not taken back, another turn first, or the same way on", () => {
    expect(after("R", [300])).toBeNull();
    expect(after("R U", [300, 500])).toBeNull();
    expect(after("R U R'", [300, 500, 700])).toBeNull();
    expect(after("R R", [300, 500])).toBeNull();
    expect(after("R L'", [300, 500])).toBeNull();
  });
  test("a false start after looking at the case counts", () => {
    expect(after("R R'", [SLIP_MS + 1, SLIP_MS + 200])).toBeNull();
    expect(after("R R'", [300, 300 + TAKE_BACK_MS + 1])).toBeNull();
  });
});
