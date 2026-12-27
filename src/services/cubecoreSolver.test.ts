import { afterAll, expect, it } from "bun:test";
import { applyMoves, solvedState, statesEqual } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import { ROUX_TRAINERS } from "@wodzik/cubecore/roux";
import { frameForBottom } from "../logic/trainerCatalog";
import { cubecoreSolver } from "./cubecoreSolver";

afterAll(() => cubecoreSolver().terminate());

it("draws a case in one worker and finds the way to it in the other, from wherever the cube is", async () => {
  const solver = cubecoreSolver();
  const from = applyMoves(solvedState(), "R U F2 L' D");
  for (const [stage, length, bottom] of [[CFOP_TRAINERS.xcross("BL"), 7, "U"], [ROUX_TRAINERS.fb(), 6, "D"], [ROUX_TRAINERS.lse(), 8, "D"]] as const) {
    const frame = frameForBottom(bottom);
    const r = (await solver.stageScramble({ stage, length, frame, from }))!;
    expect(statesEqual(applyMoves(from, r.moves), r.state)).toBe(true);
    const [way] = await solver.stageSolve(stage, r.state, { frame, limit: 1 });
    expect(way.length).toBe(length);
    expect(await solver.stageDistance(stage, r.state, { frame })).toBe(length);
  }
}, 60_000);

it("a cross is answered while the tables of an XCross are still being made", async () => {
  const solver = cubecoreSolver();
  const order: string[] = [];
  const state = applyMoves(solvedState(), "R U F");
  await Promise.all([
    solver.stageDistance(CFOP_TRAINERS.xxcross("FR", "BR"), state).then(() => order.push("xxcross")),
    solver.stageDistance(CFOP_TRAINERS.cross(), state).then(() => order.push("cross")),
  ]);
  expect(order).toEqual(["cross", "xxcross"]);
}, 60_000);
