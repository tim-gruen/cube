import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { applyMoves, formatMove, frameFor, invertMove, reframe, solvedState, statesEqual } from "@wodzik/cubecore/core";
import { randomState, seededRandom } from "@wodzik/cubecore/solve";
import { crossKey, readCross } from "../crossCoach/crossModel";
import { LENGTHS } from "./mixed";
import { SLOTS, piecesOf } from "./pieces";
import { SHORT_LENGTH, crossTable, joined, shortScramble } from "./shortScramble";

setDefaultTimeout(180_000); // many scrambles, and other work may share the machine

const cross = (s: ReturnType<typeof solvedState>, f: ReturnType<typeof frameFor>) => readCross(reframe(s, f))!;

describe("short scramble", () => {
  test("the table has every cross, as many of each length as mixed.ts counts", () => {
    expect(crossTable().byLength.slice(1).map((x) => x.length)).toEqual(Object.values(LENGTHS.cross!));
  });
  test("joined pieces: all on a solved cube, about one on a random one", () => {
    expect(joined(solvedState())).toEqual({ all: 24, pairs: 4 });
    const random = seededRandom(5);
    const n = 3000;
    let all = 0;
    for (let i = 0; i < n; i++) all += joined(randomState({ random })).all;
    expect(all / n).toBeCloseTo(1, 1);
  });
  for (const bottom of ["U", "D", "F"] as const)
    test(`${bottom} down: it leads to a cross of the length asked for, in few turns, and taking it back is no way`, () => {
      const frame = frameFor(bottom);
      const random = seededRandom(11);
      const { distance } = crossTable();
      let at = randomState({ random });
      let short = 0;
      for (let i = 0; i < 120; i++) {
        const pairs = (i % 3) as 0 | 1 | 2;
        const length = 1 + (i % 8);
        const r = shortScramble(at, frame, length, { pairs, random });
        expect(distance[crossKey(cross(r.state, frame))]).toBe(length);
        if (r.moves) {
          short++;
          expect(statesEqual(applyMoves(at, r.moves), r.state)).toBe(true);
          expect(r.moves.length).toBeGreaterThanOrEqual(SHORT_LENGTH[pairs]);
          expect(r.moves.length).toBeLessThanOrEqual(Math.max(SHORT_LENGTH[pairs], length + 2) + 2);
          let back = r.state;
          [...r.moves].reverse().forEach((m, k) => {
            back = applyMoves(back, [invertMove(m)]);
            expect(k + 1 + distance[crossKey(cross(back, frame))]).toBeGreaterThan(length);
          });
          const names = r.moves.map(formatMove);
          expect(names.some((m, k) => k > 0 && m[0] === names[k - 1][0])).toBe(false);
        }
        at = r.state;
      }
      expect(short).toBeGreaterThan(95);
    });
  test("the same cross once more: its edges are where they were", () => {
    const frame = frameFor("U");
    const random = seededRandom(2);
    const like = randomState({ random });
    const r = shortScramble(randomState({ random }), frame, 0, { like, random });
    expect(cross(r.state, frame)).toEqual(cross(like, frame));
    expect(r.moves!.length).toBeLessThanOrEqual(11);
    expect(shortScramble(like, frame, 0, { like }).moves).toEqual([]);
  });
  test("with a piece that was followed, or a pair: that is where it was too, after as few turns", () => {
    const random = seededRandom(8);
    const { distance } = crossTable();
    let [short, tries, other] = [0, 0, 0];
    for (const bottom of ["U", "D", "R"] as const)
      for (const pieces of ["corner", "both"] as const)
        for (const slot of SLOTS)
          for (let length = 1; length <= 7; length += 2) {
            const frame = frameFor(bottom);
            const like = shortScramble(randomState({ random }), frame, length, { random }).state;
            const from = randomState({ random });
            const r = shortScramble(from, frame, length, { like, keep: { slot, pieces }, random });
            tries++;
            expect(cross(r.state, frame)).toEqual(cross(like, frame));
            const [is, was] = [r.state, like].map((s) => piecesOf(reframe(s, frame), slot)!);
            expect(is.corner).toBe(was.corner);
            if (pieces === "both") expect(is.edge).toBe(was.edge);
            if (!r.moves) continue;
            short++;
            if (!statesEqual(r.state, like)) other++;
            expect(r.moves.length).toBeLessThanOrEqual(13);
            expect(statesEqual(applyMoves(from, r.moves), r.state)).toBe(true);
            let back = r.state;
            [...r.moves].reverse().forEach((m, k) => {
              back = applyMoves(back, [invertMove(m)]);
              expect(k + 1 + distance[crossKey(cross(back, frame))]).toBeGreaterThan(length);
            });
          }
    expect(short / tries).toBeGreaterThan(0.85);
    expect(other).toBeGreaterThan(0);
    // The cross alone at the same place is not enough.
    const like = randomState({ random });
    expect(shortScramble(like, frameFor("U"), 0, { like, keep: { slot: "FR", pieces: "both" } }).moves).toEqual([]);
  });
  test("a solved cube needs a full scramble, to a random cube with such a cross", () => {
    const r = shortScramble(solvedState(), frameFor("U"), 5, { random: seededRandom(1) });
    expect(r.moves).toBeNull();
    expect(joined(r.state).all).toBeLessThan(6);
  });
});
