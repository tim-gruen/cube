import { expect, test } from "bun:test";
import { applyMoves, checks, solvedState, view } from "@wodzik/cubecore/core";
import { goodWay } from "../../services/f2lPatterns";
import { syntheticF2ls } from "../../testing/syntheticF2l";
import type { TrainerAttempt } from "../../types/trainer";
import { positionOf, solves } from "../f2lPatterns/good";
import { frameForBottom } from "../trainerCatalog";
import { joined, joinedAfter, mostWasteful, opened, rawOfDrill, readPairs, whyShorter, worthIt } from "./read";

const as = (a: TrainerAttempt): TrainerAttempt => ({ ...a, type: "f2l" });
const pairsOf = (a: TrainerAttempt) => readPairs(rawOfDrill(as(a))!, goodWay);

test("an F2L of good solutions has nothing to stop for", () => {
  for (const { attempt } of syntheticF2ls({ tries: 6, miss: 0, seed: 4 })) expect(mostWasteful(pairsOf(attempt))).toBeNull();
});

test("a detour is found, and the way shown solves exactly that position in fewer turns", () => {
  const made = syntheticF2ls({ tries: 8, miss: 0.6, seed: 9, rotate: 0.4, lostWay: { detour: 1 } });
  let found = 0;
  for (const { attempt, missed } of made) {
    const p = mostWasteful(pairsOf(attempt));
    if (!p || (!missed.length && p.rotated)) continue;
    expect(missed.length).toBeGreaterThan(0);
    found++;
    expect(solves(p.setup, p.slot, p.way!.tokens)).toBe(true);
    expect(solves(p.setup, p.slot, p.own)).toBe(true);
    if (!p.rotated) expect(p.used - p.way!.tokens.length).toBeGreaterThanOrEqual(3);
    expect(p.used).toBe(p.own.length);
  }
  expect(found).toBeGreaterThan(3);
});

test("how fast it was turned changes nothing", () => {
  for (const { attempt } of syntheticF2ls({ tries: 3, miss: 0.6, seed: 5, lostWay: { detour: 1 } })) {
    const slow = { ...attempt, moves: attempt.moves.map((m) => ({ ...m, relativeMs: m.relativeMs * 6, timestamp: m.relativeMs * 6 })) };
    const [a, b] = [mostWasteful(pairsOf(attempt)), mostWasteful(pairsOf(slow))];
    expect(b?.n).toBe(a?.n as never);
    expect(b?.way?.written).toBe(a?.way?.written as never);
  }
});

test("without the gyroscope the pair is seen in the drill's own hold", () => {
  const { attempt } = syntheticF2ls({ tries: 1, miss: 1, seed: 9, gyro: false, lostWay: { detour: 1 } })[0];
  for (const p of pairsOf(attempt)) expect(p.hold.id).toBe(attempt.frameId!);
});

const solved = view(solvedState(), frameForBottom("U"));
test("joined: only when corner and edge sit together as at home", () => {
  expect(joined(solved, "FR")).toBe(true);
  expect(joined(applyMoves(solved, "R U R'"), "FR")).toBe(true);
  expect(joined(applyMoves(solved, "R U R' U2 R U' R'"), "FR")).toBe(false);
  expect(joined(applyMoves(solved, "R2"), "FR")).toBe(true);
  for (const s of checks.SLOTS) expect(joined(solved, s)).toBe(true);
});
test("joinedAfter and opened count on the cube", () => {
  const v = applyMoves(solved, "R U R'");
  expect(joinedAfter(v, "FR", ["R", "U'", "R'"])).toBe(0);
  expect(opened(v, ["R", "U'", "R'"])).toBe(1);
  const away = applyMoves(solved, "R U R' U2 R U' R'");
  expect(joinedAfter(away, "FR", ["R", "U", "R'", "U2", "R", "U'", "R'"])).toBeGreaterThan(0);
  expect(opened(away, ["R", "U", "R'", "U2", "R", "U'", "R'"])).toBe(2);
});

test("the reason is only one the two ways show", () => {
  const v = applyMoves(solved, "R U R'");
  const way = { caseId: null, written: "R U' R'", tokens: ["R", "U'", "R'"] };
  const p = { setup: v, slot: "FR" as const, way, lost: [], rotated: false };
  expect(whyShorter({ ...p, own: ["U", "R", "U2", "U", "R'"] })).toBeNull();
  expect(whyShorter({ ...p, own: ["R", "U'", "R'"], rotated: true })).toContain("whole cube");
  expect(whyShorter({ ...p, own: ["U", "U'", "R", "U'", "R'"], lost: [{ kind: "to-and-fro", pair: 0, from: 0, to: 1, turns: 2, slot: "FR" }] })).toBe("2 of your turns only took each other back.");
});

test("a turn of the whole cube is worth saving only where nothing is paid for it", () => {
  const v = positionOf("F2L 1", "BL", solved)!;
  const way = goodWay(v, "BL", [], frameForBottom("U"))!;
  expect(worthIt(way, way.tokens, true)).toBe(!/(^|\s)[xyzdu]/.test(way.written));
  expect(worthIt(way, way.tokens, false)).toBe(false);
});
