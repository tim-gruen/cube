import { describe, expect, test } from "bun:test";
import { FACELETS, applyMoves, colorAt, solvedState } from "@wodzik/cubecore/core";
import { CROSS_HOME, TOKENS, parseTokens, readCross, turnAll } from "../crossCoach/crossModel";
import { NORMALS, edgeInSpace, fitting, joints, waiting } from "./cross";

const words = (s: string) => parseTokens(s.split(" "));
/** Places reached by the turns of a scramble seen in the thread the theory comes from; held, white down. */
const back = (s: string) => turnAll(CROSS_HOME, [...words(s)].reverse().map((m) => m - (m % 3) + (2 - (m % 3))));

describe("the cross edges in space", () => {
  test("each sticker is where the real cube has it", () => {
    let state = solvedState();
    let n = 7;
    for (let i = 0; i < 300; i++) {
      n = (n * 48271) % 2147483647;
      state = applyMoves(state, TOKENS[n % 18]);
      const cross = readCross(state)!;
      for (let e = 0; e < 4; e++) {
        const { at, bottom, side } = edgeInSpace(cross, e);
        const shown = (face: number) => {
          const i = FACELETS.findIndex((f) => "URFDLB".indexOf(f.face) === face && at.every((v, k) => v === f.pos[k]));
          return colorAt(state, i);
        };
        expect(shown(bottom)).toBe(3);
        expect(shown(side)).toBe([1, 2, 4, 5][e]);
        expect(at.reduce((t, v, k) => t + v * NORMALS[bottom][k], 0)).toBe(1);
      }
    }
  });
  test("a solved cross fits all round, and nothing waits", () => {
    expect(fitting(CROSS_HOME)).toEqual([0, 1, 2, 3]);
    expect(joints(CROSS_HOME)).toHaveLength(4);
    expect(waiting(CROSS_HOME)).toEqual([]);
  });
  test("fitting does not ask where on the bottom", () => {
    expect(fitting(turnAll(CROSS_HOME, words("D")))).toHaveLength(4);
    expect(fitting(turnAll(CROSS_HOME, words("R")))).toEqual([1, 2, 3]);
  });
  test("the same pair joined in two ways: once green waits, once nothing does", () => {
    const start = back("U' F2 R D' R");
    const good = turnAll(start, words("U' F2"));
    const bad = turnAll(start, words("D' L2"));
    expect(joints(good)).toEqual([[2, 3]]);
    expect(joints(bad)).toEqual([[2, 3]]);
    expect(waiting(good)).toEqual([1]);
    expect(waiting(bad)).toEqual([]);
  });
});
