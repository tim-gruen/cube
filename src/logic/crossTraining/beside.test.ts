import { expect, test } from "bun:test";
import { type State, applyMoves, encodeState, reframe, solvedState, statesEqual, unreframe } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { frameForBottom } from "../trainerCatalog";
import { waysBeside } from "./beside";

const frame = frameForBottom("U");
const made = (state: State, moves: string) => ({ caseState: encodeState(state)!, frameId: frame.id, moves: moves.split(" ").map((move, i) => ({ move, timestamp: i })) as TrainerAttempt["moves"] });
/** The case that these turns (as held) solve. */
const caseOf = (held: string) => unreframe(applyMoves(solvedState(), held.split(" ").reverse().map((m) => (m.includes("2") ? m : m.includes("'") ? m[0] : `${m}'`)).join(" ")), frame);

test("both are lettered as held, and each turn does to the cube what its letter says", () => {
  const state = caseOf("R F D");
  // White down, green in front: the cube calls the held R "L", the held F "F", the held D "U".
  const w = waysBeside(made(state, "L F U"), { tokens: ["R", "F2", "D"] }, true)!;
  expect(w.yours.tokens).toEqual(["R", "F", "D"]);
  expect(w.shared).toBe(1);
  const held = applyMoves(reframe(state, frame), "R F2 D");
  expect(statesEqual(applyMoves(state, w.better.moves), unreframe(held, frame))).toBe(true);
});

test("two quarters are one turn, and independent turns in the other order are the same way", () => {
  const state = caseOf("R L F2 D");
  expect(waysBeside(made(state, "R L F F U"), { tokens: ["R", "L", "F2", "D"] }, true)).toMatchObject({ yours: { tokens: ["L", "R", "F2", "D"] }, shared: 4 });
});

test("another front: the own way in the letters of the better one's hold", () => {
  const other = frameForBottom("U");
  const turned = { ...other, id: other.id, face: { ...other.face, F: other.face.R, R: other.face.B, B: other.face.L, L: other.face.F } };
  const w = waysBeside(made(solvedState(), "L"), { tokens: ["F"], frame: turned }, false)!;
  expect(w.yours.tokens).toEqual(["F"]);
  expect(w.shared).toBe(1);
});

test("a case that can't be read has none", () => {
  expect(waysBeside({ moves: [], frameId: frame.id, caseState: "x" }, { tokens: ["R"] }, true)).toBeNull();
});
