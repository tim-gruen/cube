import { describe, expect, test } from "bun:test";
import "../../testSetup";
import { FRAMES, applyMoves, formatMove, invert, parseAlg, solvedState, toFaceTurns, transformMoves, unreframe } from "@wodzik/cubecore/core";
import { loadAlgGroup } from "../../services/algorithmStore";
import { viewOf } from "./cues";
import { references, ruleOf, shownBefore, stickerName, turnShown } from "./lastTurn";

const TURNS = ["", "U", "U2", "U'"];
const algs = loadAlgGroup("pll").flatMap((c) => c.algList.map((v) => ({ name: c.name, isDefault: !!v.isDefault, alg: v.alg.replace(/[()]/g, " ") })));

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
  test("the rule in words", () => {
    expect(ruleOf({ at: 9, shift: 0 })).toEqual([{ side: "front", turn: "" }, { side: "left", turn: "U" }, { side: "back", turn: "U2" }, { side: "right", turn: "U'" }]);
    // on the right side: the side on its right is the back
    expect(ruleOf({ at: 13, shift: 0 }).find((r) => r.side === "back")!.turn).toBe("U'");
    expect(stickerName(14)).toBe("the right sticker on the right side");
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
