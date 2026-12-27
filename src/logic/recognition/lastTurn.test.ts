import { describe, expect, test } from "bun:test";
import "../../testSetup";
import { FRAMES, applyMoves, formatMove, invert, parseAlg, solvedState, toFaceTurns, transformMoves, unreframe } from "@wodzik/cubecore/core";
import { loadAlgGroup, resetAlgGroup, updateCase } from "../../services/algorithmStore";
import { viewOf } from "./cues";
import { reduceGroups } from "../insights/algCompare";
import { references, ruleOf, shownBefore, stickerName, turnShown, withoutTopTurns } from "./lastTurn";

const TURNS = ["", "U", "U2", "U'"];
const algs = loadAlgGroup("pll").flatMap((c) => c.algList.map((v) => ({ name: c.name, isDefault: !!v.isDefault, alg: v.alg.replace(/[()]/g, " ") })));

/** Turns of opposite sides next to each other in one order. */
const sorted = (turns: string) => reduceGroups(turns.split(" ")).map((g) => JSON.stringify(Object.entries(g.net).sort())).join();

describe("the last turn, before the first", () => {
  test("every sticker in sight tells it, for every listed algorithm and each last turn", () => {
    for (const { alg } of algs) {
      const refs = references(alg);
      expect(refs).toHaveLength(6);
      for (const turn of TURNS) {
        // (as the cube reports them: the top stays the top, however an algorithm leaves the cube in the hands)
        const start = applyMoves(solvedState(), invert([...toFaceTurns(alg).moves, ...parseAlg(turn)]));
        for (const r of refs) expect<string>(turnShown(viewOf(start), r)).toBe(turn);
      }
    }
  }, 60_000);
  test("the table of the research (06, section 4), for the default algorithms", () => {
    // F left, middle, right = 9 … 11, R left, middle, right = 12 … 14
    const TABLE: Record<string, number[]> = { Aa: [9, 10, 13], Ab: [9, 10, 13], E: [10, 13], F: [9, 13], Ga: [9], Gb: [9], Gc: [9], Gd: [9], H: [9, 11, 12, 14], Ja: [9, 10], Jb: [10, 11, 12], Z: [13], Na: [10, 11, 12], Nb: [9, 10, 14], Ra: [11, 12], Rb: [10, 14], T: [9, 10], Ua: [9, 11, 12, 14], Ub: [9, 11, 12, 14], V: [9, 10, 14], Y: [9, 10, 13, 14] };
    const mine = Object.fromEntries(loadAlgGroup("pll").map((c) => [c.name, references((c.algList.find((v) => v.isDefault) ?? c.algList[0]).alg.replace(/[()]/g, " ")).filter((r) => r.shift === 0).map((r) => r.at).sort((a, b) => a - b)]));
    expect(mine).toEqual(TABLE);
  });
  test("whichever algorithm is the user's: seen from the side it was begun from, and by the rule shown beside it", () => {
    const down = FRAMES.filter((f) => f.face.D === "U");
    for (const c of loadAlgGroup("pll"))
      // (all 1370 hold; one in five is quick enough to run every time)
      for (const chosen of c.algList.filter((v, i) => v.isDefault || i % 5 === 0)) {
        updateCase("pll", { ...c, algList: c.algList.map((v) => ({ ...v, isDefault: v.id === chosen.id })) });
        const own = withoutTopTurns(chosen.alg);
        const rule = references(own)[0];
        const key = (f: (typeof down)[number]) => transformMoves(own, f).map(formatMove).join(" ");
        for (const front of down)
          for (const turn of TURNS) {
            const start = unreframe(applyMoves(solvedState(), invert([...own, ...parseAlg(turn)])), front);
            const s = shownBefore(c.name, start, key(front).split(" "), down[0]);
            expect<string>(s.turn).toBe(turn);
            expect(s.ref).toEqual(rule);
            // the same turns from two sides are the same thing (H, Z): no telling them apart
            if (s.hold.id !== front.id) expect(sorted(key(s.hold))).toBe(sorted(key(front)));
          }
      }
    resetAlgGroup("pll");
  }, 120_000);
  test("turns of the top around an algorithm are no part of its rule", () => {
    const alg = "R U R' U' R' F R2 U' R' U' R U R' F'";
    for (const around of [`U ${alg}`, `U' ${alg} U2`, `(${alg}) U`]) expect(withoutTopTurns(around).map(formatMove).join(" ")).toBe(alg);
    expect(references(withoutTopTurns(`${alg} U`))[0]).toEqual(references(alg)[0]);
  });
  test("the last turn brings the sticker to the side of its colour, as the steps say", () => {
    for (const { alg } of algs) {
      const r = references(alg)[0];
      if (r.shift) continue;
      for (const { side, turn } of ruleOf(r)) {
        // solved but for the last turn, that place has the colour of the side it goes to
        const before = viewOf(applyMoves(solvedState(), invert(parseAlg(turn)))).stickers;
        expect(before[r.at]).toBe({ front: "F", right: "R", back: "B", left: "L" }[side]);
      }
    }
  });
  test("the rule in words", () => {
    expect(ruleOf({ at: 9, shift: 0 })).toEqual([{ side: "front", turn: "" }, { side: "left", turn: "U" }, { side: "back", turn: "U2" }, { side: "right", turn: "U'" }]);
    // on the right side: the side on its right is the back
    expect(ruleOf({ at: 13, shift: 0 }).find((r) => r.side === "back")!.turn).toBe("U'");
    expect(stickerName(14)).toBe("the far right sticker on the right side");
  });
  test("yellow on top, from any side: what was shown before the PLL just done", () => {
    const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const down = FRAMES.filter((f) => f.face.D === "U");
    for (const front of down)
      for (const turn of TURNS) {
        const held = parseAlg(`${T} ${turn}`);
        const state = unreframe(applyMoves(solvedState(), invert(held)), front);
        const moves = transformMoves(parseAlg(T), front).map(formatMove);
        const s = shownBefore("T", state, moves, down[0]);
        expect(s.hold.id).toBe(front.id);
        expect<string>(s.turn).toBe(turn);
        expect(s.ref).toEqual({ at: 10, shift: 0 });
      }
  });
});
