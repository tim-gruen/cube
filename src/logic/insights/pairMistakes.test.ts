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
    const whole = solves.map((s) => computeFacts(s)!).filter((f) => f.units.find((u) => u.id === "f2l-1")!.moves <= 14);
    expect(whole.length).toBeGreaterThan(300);
    const flagged = whole.flatMap((f) => f.mistakes.filter((m) => m.unit.startsWith("f2l")).map((m) => `${f.id} ${m.kind} ${m.unit}`));
    expect(flagged).toEqual([]);
  }, 60_000);
});

describe("detectPairMistakes: only an insert of the pair itself", () => {
  /** `set`: from a solved cube to where the F2L begins; `steps`: turns, or the wait before the next one. `ends`: after which turn a pair counts as solved. (Slots solved in the set-up are used as open ones, so what is broken says nothing here.) */
  const found = (set: string, steps: (string | number)[], ends: number[] = []) => {
    const moves: string[] = [];
    const gaps: number[] = [];
    let wait = 150;
    for (const s of steps)
      if (typeof s === "number") wait = s;
      else
        for (const m of s.split(" ")) {
          moves.push(m);
          gaps.push(wait);
          wait = 150;
        }
    const states = [applyMoves(solvedState(), set)];
    for (const m of moves) states.push(applyMoves(states.at(-1)!, m));
    return detectPairMistakes((i) => states[i], (i) => moves[i], (i) => gaps[i] ?? 0, 0, moves.length - 1, ends).filter((m) => m.kind !== "pairBroken");
  };

  it("a built pair put into the wrong slot, looked at and taken out", () => {
    expect(found("R U R'", ["U2 L U' L'", 500, "L U L' U"])).toMatchObject([{ kind: "misslot", pair: "FR", slot: "BL", atMove: 3, fromMove: 3, toMove: 4, parked: false }]);
  });
  it("left there while another pair is solved: only the take-out counts, not the other pair", () => {
    // the turns of the other pair do not matter here, only that one is said to end
    expect(found("R U R'", ["U2 L U' L'", 900, "R U R' U' R U' R'", 900, "L U L' U"], [10])).toMatchObject([{ kind: "misslot", pair: "FR", slot: "BL", atMove: 3, fromMove: 10, toMove: 11, parked: true }]);
  });
  it("a pair that lay in the wrong slot from the start, out for a moment and back", () => {
    expect(found("R U R' U2 L U' L'", ["L U L' U R U' R' U' L U' L'", 900, "L U L' U"])).toEqual([]);
  });
  it("a piece of the next pair taken out, and a pair that was not built went in for it", () => {
    const set = "L U' L' R' U' R U L' U L";
    const steps = (look: number) => ["U2 R' U' R", look, "U2 L U L' U2", 500, "R' U R U"];
    expect(found(set, steps(500), [7])).toEqual([]);
    // a long look at it: it was meant to be the pair's own slot
    expect(found(set, steps(1000), [7])).toMatchObject([{ kind: "misslot", pair: "FL", slot: "BR", parked: true }]);
  });
  it("both pieces of a pair fall into their slot apart from each other, and lie there while another pair is solved", () => {
    const set = "R U R' L U' L' U'";
    expect(found(set, ["R U R'", 500, "U L U L' U'", 500, "R U R' U"], [7])).toEqual([]);
    // taken out at once after a look, with nothing else solved: that was the pair
    expect(found(set, ["R U R'", 900, "R U' R' U"])).toMatchObject([{ kind: "twisted", pair: "FR" }]);
  });
});
