import "../testSetup";
import { afterEach, describe, expect, test } from "bun:test";
import { gripOf, multiply, normalize } from "@wodzik/cubecore/bluetooth";
import { formatAlg, invert, parseAlg } from "@wodzik/cubecore/core";
import type { SolveRecord } from "../types/solve";
import { tokensOf } from "../logic/algDrill/turns";
import { aroundUp } from "../logic/gyroHold";
import { rotationCount, solveTokens } from "../logic/solveRotations";
import { seeded, turnedByHand } from "../testing/hands";
import { addSolveTrack, heldSolve, loadSolveTracks, resetSolveTracks, rotationSpansOf } from "./solveTracks";

const PARTS = {
  cross: "R' D F",
  f2l: "R U R' U' L' U L U R U2 R' y U' L' U L R U' R' U R U R' U L' U' L",
  oll: "f R U R' U' f'",
  pll: "R U R' U' R' F R2 U' R' U' R U R' F'",
};
const written = Object.values(PARTS).flatMap(tokensOf);
/** A solve with yellow on top as the cube would report it; how it was held is recorded wrong. */
function solve(id: string, turn: number) {
  const made = turnedByHand(written, gripOf("D", "F"), { random: seeded(12), tps: 5 });
  const count = (upTo: number) => turnedByHand(Object.values(PARTS).slice(0, upTo).flatMap(tokensOf), gripOf("D", "F"), { random: seeded(12), tps: 5 }).moves.length;
  const moves = made.moves.map((m) => ({ ...m, timestamp: m.relativeMs, phase: "active" as const }));
  const boundary = (stage: string, n: number, detail?: string) => ({ stage, moveIndex: n - 1, timestampMs: moves[n - 1].relativeMs, ...(detail && { detail }) });
  const record = {
    id, endedAt: 1, sessionId: "s", timeMs: moves.at(-1)!.relativeMs, method: "CFOP", isDNF: false, moves,
    scramble: formatAlg(invert(parseAlg(moves.map((m) => m.move).join(" ")))),
    cfop: [boundary("cross", count(1), "U"), boundary("f2l-1", 12), boundary("f2l-2", 18), boundary("f2l-3", 22), boundary("f2l-4", count(2)), boundary("oll", count(3)), boundary("pll", count(4))],
    startRotation: "x", rotations: [{ after: 20, t: 4000, move: "z" }], hasOrientationTrack: true,
  } as unknown as SolveRecord;
  addSolveTrack(id, made.track.map(({ t, q }) => ({ t, q: normalize(multiply(aroundUp(turn), q)) })));
  return record;
}
afterEach(resetSolveTracks);

describe("a solve as it was held", () => {
  test("its two-layer turns and its one regrip, whatever was recorded and wherever the front was", async () => {
    await loadSolveTracks();
    for (const turn of [0, 90, 40]) {
      const record = solve(`s${turn}`, turn);
      const held = heldSolve(record);
      const tokens = solveTokens(held);
      const oll = tokens.filter((t) => t.kind === "move" && t.index > record.cfop[4].moveIndex && t.index <= record.cfop[5].moveIndex);
      expect(oll.map((t) => t.move).join(" ")).toBe(PARTS.oll);
      expect(rotationCount(tokens)).toBe(1);
      const spans = rotationSpansOf(record)!;
      expect(spans.map((s) => s.move)).toEqual(["y"]);
      expect(spans[0].toMs - spans[0].fromMs).toBeGreaterThan(80);
      // the record itself, and its turns, are left as they are
      expect(record.rotations).toHaveLength(1);
      expect(held.moves).toBe(record.moves);
    }
  });
  test("without a track it is left alone", async () => {
    await loadSolveTracks();
    const { hasOrientationTrack: _, ...record } = solve("none", 0);
    expect(heldSolve(record as SolveRecord)).toBe(record as SolveRecord);
  });
});
