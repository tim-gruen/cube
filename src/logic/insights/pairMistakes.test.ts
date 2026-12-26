import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { F2L_CASES } from "@wodzik/cubecore/cfop";
import { applyMoves, checks, formatAlg, invert, parseAlg, solvedState, toFaceTurns } from "@wodzik/cubecore/core";
import { syntheticHistory } from "../../testing/syntheticHistory";
import { computeFacts } from "./facts";
import { SLOTS, detectPairMistakes } from "./pairMistakes";
import type { Slot } from "./types";

/** Takes a slot's pair out, the cross and the other pairs kept. */
const OUT: Record<Slot, string> = { FR: "R U R'", FL: "L' U' L", BR: "R' U' R", BL: "L U L'" };

describe("detectPairMistakes: a standard algorithm is never a mistake", () => {
  for (const [name, pace] of [["fluent", 150], ["with a stop at every turn", 450]] as const)
    for (const open of [0, 1, 3])
      it(`all cases, slots and AUFs, ${name}, ${open} other pairs open`, () => {
        const flagged: string[] = [];
        for (const c of F2L_CASES)
          for (const slot of SLOTS)
            for (const auf of ["", "U", "U2", "U'"])
              for (const halves of [true, false]) {
                const alg = formatAlg(toFaceTurns(`${auf} ${c.algs[slot].replace(/[()]/g, " ")}`).moves);
                const end = applyMoves(solvedState(), SLOTS.filter((s) => s !== slot).slice(0, open).map((s) => OUT[s]).join(" U "));
                // a smart cube reports R2 as R R
                const moves = alg.split(" ").flatMap((m) => (halves && m.endsWith("2") ? [m[0], m[0]] : [m]));
                const states = [applyMoves(end, formatAlg(invert(parseAlg(alg))))];
                for (const m of moves) states.push(applyMoves(states.at(-1)!, m));
                expect(checks.solvedPairs(states.at(-1)!)).toContain(slot);
                const gap = (i: number) => (i >= moves.length ? 900 : moves[i] === moves[i - 1] ? 60 : pace);
                const found = detectPairMistakes((i) => states[i], (i) => moves[i], gap, 0, moves.length - 1, [moves.length - 1]);
                if (found.length) flagged.push(`${c.id} ${slot} ${alg}: ${found.map((x) => x.kind).join(", ")}`);
              }
        expect(flagged).toEqual([]);
      });

  it("whole solves made of standard algorithms have no mistake in F2L", () => {
    const { solves } = syntheticHistory({ solves: 400, seed: 11, plants: { mistakeShare: 0 } });
    // A made-up cross can be done before its last turns; what those do to the pairs is no algorithm. The first pair is too long then.
    const whole = solves.filter((s) => computeFacts(s)!.units.find((u) => u.id === "f2l-1")!.moves <= 14);
    expect(whole.length).toBeGreaterThan(300);
    const flagged = whole.flatMap((s) => (computeFacts(s)?.mistakes ?? []).filter((m) => m.unit.startsWith("f2l")).map((m) => `${s.id} ${m.kind} ${m.unit}`));
    expect(flagged).toEqual([]);
  });
});
