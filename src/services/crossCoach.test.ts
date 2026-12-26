import { afterAll, expect, it } from "bun:test";
import { applyMoves, checks, solvedState, view } from "@wodzik/cubecore/core";
import { frameForBottom } from "../logic/trainerCatalog";
import { canCoach, coachCross } from "./crossCoach";
import { cubecoreSolver } from "./cubecoreSolver";

afterAll(() => cubecoreSolver().terminate());

it("coaches a cross through the real solver worker, and stops when aborted", async () => {
  const state = applyMoves(solvedState(), "R U F2 L' D B U2 R' F L2 D' B2");
  const frame = frameForBottom("U");
  const abort = new AbortController();
  const dropped = coachCross(state, frame, { signal: abort.signal });
  abort.abort();
  await expect(dropped).rejects.toThrow();
  const list = await coachCross(state, frame);
  expect(list.length).toBeGreaterThan(0);
  for (const s of list) expect(checks.crossSolved(applyMoves(view(state, s.frame ?? frame), s.alg))).toBe(true);
});

it("is for the cross only", () => {
  expect(canCoach("cross")).toBe(true);
  expect(canCoach("xcross")).toBe(false);
});
