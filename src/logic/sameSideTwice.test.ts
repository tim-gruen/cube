import { describe, expect, test } from "bun:test";
import { gripOf } from "@wodzik/cubecore/bluetooth";
import { FRAMES } from "@wodzik/cubecore/core";
import oll from "../algs/formatted_oll.json";
import pll from "../algs/formatted_pll.json";
import { seeded, turnedByHand } from "../testing/hands";
import { heldMove } from "./algDrill/hold";
import { readTurns, tokensOf } from "./algDrill/turns";
import { followSequence, sequenceTarget } from "./cubecoreSequence";
import { identityOrientation } from "./moveParser";

const front = FRAMES.find((f) => f.face.D === "U" && f.face.F === "F")!;
const reports = (alg: string, seed: number) => turnedByHand(tokensOf(alg), gripOf("D", "F"), { random: seeded(seed), tps: 6 }).moves.map((m) => ({ move: heldMove(m.move, front), at: m.relativeMs }));

describe("an algorithm on a smart cube, done as it is written", () => {
  test("no OLL or PLL with two-layer turns or slices is called wrong, in whatever order a slice's sides arrive", () => {
    const algs = [...oll, ...pll].flatMap((c) => c.algList.map((v) => v.alg)).filter((a) => /[rlfbudMES]/.test(a) && tokensOf(a).every((t) => /^[RLUDFBrlfbudMESxyz](2'?|')?$/.test(t)));
    expect(algs.length).toBeGreaterThan(400);
    for (const seed of [1, 2, 3]) for (const alg of algs) expect({ alg, slip: readTurns(alg, reports(alg, seed))?.slip }).toEqual({ alg, slip: undefined });
  });
  test("between a d and the U2 after it the turn that is due is the rest of the U2", () => {
    const at = (turns: string[]) => followSequence("d U2 R", sequenceTarget(null, identityOrientation()), turns)!;
    expect(at(["U"]).next).toMatchObject({ kind: "next", token: 1 });
    expect(at(["U", "U"]).progress.undo).toEqual([]);
    expect(at(["U", "U"]).progress.tokens).toEqual(["done", "partial", "todo"]);
    expect(at(["U", "U"]).next).toMatchObject({ kind: "finish", token: 1 });
    expect(at(["U", "U", "U"]).next).toMatchObject({ kind: "next", token: 2 });
  });
  test("a wrong turn stays one", () => {
    expect(followSequence("d U2 R", sequenceTarget(null, identityOrientation()), ["U", "R"])!.progress.undo.length).toBe(1);
    expect(followSequence("M2 R U", sequenceTarget(null, identityOrientation()), ["R", "U"])!.progress.undo.length).toBe(1);
  });
});
