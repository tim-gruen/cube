import { expect, test } from "bun:test";
import "../../testSetup";
import { FAULTS, type Outcome, lookAfter, plansOf, practise } from "../../testing/cured";
import { parseTokens } from "../crossCoach/crossModel";
import { type TurnTrace, paceIn } from "../turnSpeed";
import { isCase, measureOf } from "./measure";
import { practised } from "./review";
import type { CoachRow } from "./types";

const SLOW = 240_000;

// The main lines of the table in docs/coach/07-simulated-learners.md, "Third round"; all of it: bun scripts/coach-check.ts cured.
// These three were judged by the turning of F2L or the whole solve, and called stuck when they were cured.
for (const name of ["a slow sequence", "stops inside pairs", "the same, one corner first"])
  test(`${name}: cured, it is seen after two weeks; as before, it is not called better`, () => {
    for (const seed of [1, 2]) {
      const p = practise(FAULTS[name], seed);
      const say = (o: Outcome, evenings: number) => {
        const { rows, now } = lookAfter(p, o, evenings);
        return practised(plansOf(FAULTS[name], evenings), rows, now)[0];
      };
      for (const evenings of [10, 20]) {
        expect(say("cured", evenings)).toMatchObject({ verdict: "faster" });
        expect(say("half", evenings).stuck).toBeUndefined();
        expect(say("same", evenings).verdict).not.toBe("faster");
      }
    }
  }, SLOW);

test("a case that came up three times is not judged: neither better nor stuck", () => {
  const p = practise({ ...FAULTS["one PLL slow"], before: 100 }, 1);
  const { rows, now } = lookAfter(p, "cured", 5);
  const [x] = practised(plansOf(FAULTS["one PLL slow"], 5), rows, now);
  expect(x).toMatchObject({ verdict: "wait", change: null });
  expect(x.stuck).toBeUndefined();
}, SLOW);

test("measured is what the drill was for, not only its skill", () => {
  const pair = (slot: string, look: number, pause: number, moves: number, ok = true) => ({ slot, held: null, case: null, look, pause, turn: 1500, moves, ok });
  const r = {
    ms: 15_000,
    parts: { cross: 2000, f2l_wait: 3000, f2l_turn: 6000, mistakes: 900 },
    cross: { pause: 400, moves: 8, ok: true },
    pairs: [pair("FR", 900, 100, 8), pair("BL", 700, 200, 7), pair("FL", 300, 300, 9), pair("BR", 5000, 5000, 30, false)],
    wrongIn: { cross: 100, f2l: 700, oll: 0, pll: 100 },
    wrong: { undo: 800, pair: 0, alg: 0, auf: 100 },
  } as unknown as CoachRow;
  const of = (...x: Parameters<typeof measureOf>) => measureOf(...x).of(r);
  expect([of("cross"), of("cross", { id: "cross-moves" }), of("cross", { id: "cross-along" }), of("cross", { id: "cross-undo" })]).toEqual([2000, 8, 8, 100]);
  expect([of("first-corner"), of("first-edge"), of("two-pairs")]).toEqual([900, 900, 700]);
  expect([of("lookahead"), of("lookahead", { id: "slot-unseen", slots: ["BL"] }), of("lookahead", { id: "late-pair", pair: 3 }), of("lookahead", { id: "late-pair", pair: 4 })]).toEqual([1500, 700, 300, null]);
  // the first pair waits for something else than the others
  expect(of("lookahead", { id: "slot-unseen", slots: ["FR"] })).toBeNull();
  expect([of("slots:moves"), of("slots:moves", { id: "pair-stop" }), of("slots:moves", { id: "f2l-moves" }), of("slots:moves", { id: "undo-inside" })]).toEqual([6000, 800, 32, 700]);
  expect(of("recog:pll", { id: "auf-before" })).toBe(100);
  // how the cube was held is not known: nothing to say
  expect(of("turns:R U R'")).toBeNull();
  expect([isCase("fix:pll:T"), isCase("turns:R U R'"), isCase("cross")]).toEqual([true, false, false]);
});

test("the pace of a sequence is against the turns around it", () => {
  const [R, U, Ri] = parseTokens(["R", "U", "R'"]);
  const run = (k: number): TurnTrace => [[200 * k, R, U, 200 * k, 0, Ri, 400 * k, 0, U, 180 * k, 0]];
  expect(paceIn(run(1), ["U", "R'"])).toBe(2);
  // the whole day slower: the same
  expect(paceIn(run(1.5), ["U", "R'"])).toBeCloseTo(2, 5);
  expect(paceIn(run(1), ["U", "R'"], "turn")).toBe(2);
  expect(paceIn(run(1), ["R'", "R'"])).toBeNull();
});
