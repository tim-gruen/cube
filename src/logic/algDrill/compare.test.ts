import { describe, expect, test } from "bun:test";
import type { AlgorithmAttempt } from "../../types/algorithm";
import { rng } from "../../testing/madeSolve";
import { ROUND, othersOf, verdictOf, whoseTurn } from "./compare";

const DAY = 86_400_000;
const T0 = new Date(2026, 11, 1, 12).getTime();
/** Five tries on each day given, around `ms`. */
const tries = (versus: string, ms: number, days: number[], wrong = 0): AlgorithmAttempt[] =>
  days.flatMap((d) => [
    ...Array.from({ length: wrong }, () => ({ time: 9, hadErrors: true, versus, at: T0 + d * DAY + 1 })),
    ...[-80, 40, 0, 60, -20].map((x, i) => ({ time: (ms + x) / 1000, hadErrors: false, versus, at: T0 + d * DAY + i })),
  ]);
const v = (id: string, times: AlgorithmAttempt[] = []) => ({ id, times });

describe("two algorithms by the clock", () => {
  test("five each, and neither always the warmer one", () => {
    const order = Array.from({ length: ROUND }, (_, i) => whoseTurn(i));
    expect(order.filter((x) => x === "mine")).toHaveLength(5);
    const place = (w: string) => order.reduce((s, x, i) => s + (x === w ? i : 0), 0);
    expect(Math.abs(place("mine") - place("other"))).toBeLessThanOrEqual(5);
    expect(whoseTurn(ROUND)).toBeNull();
  });
  test("one day decides nothing, two days with a clear difference do", () => {
    expect(verdictOf(v("a", tries("b", 1900, [0])), v("b", tries("a", 1500, [0])))).toMatchObject({ state: "day" });
    const two = verdictOf(v("a", tries("b", 1900, [0, 4])), v("b", tries("a", 1500, [0, 4], 1)))!;
    expect(two).toMatchObject({ state: "other", mine: { tries: 10, wrong: 0 }, other: { tries: 10 } });
    expect(Math.round(two.diffMs)).toBe(400);
    expect(two.other.wrong).toBeGreaterThan(0);
    expect(verdictOf(v("a", tries("b", 1500, [0, 4])), v("b", tries("a", 1900, [0, 4])))!.state).toBe("mine");
    expect(verdictOf(v("a", tries("b", 1500, [0, 4])), v("b", tries("a", 1510, [0, 4])))!.state).toBe("same");
  });
  test("one stumble does not hide a clear difference; chance alone seldom makes one", () => {
    const mine = tries("b", 1900, [0, 4]);
    expect(verdictOf(v("a", [{ ...mine[0], time: 9 }, ...mine.slice(1)]), v("b", tries("a", 1500, [0, 4])))!.state).toBe("other");
    const random = rng(5);
    const noisy = (versus: string) => tries(versus, 0, [0, 4]).map((t) => ({ ...t, time: 1.6 + 0.3 * (random.next() + random.next() + random.next()) }));
    const called = Array.from({ length: 400 }, () => verdictOf(v("a", noisy("b")), v("b", noisy("a")))!.state).filter((s) => s !== "same").length;
    expect(called / 400).toBeLessThan(0.09);
  });
  test("a new one that was slow on its first day is judged by the last two rounds", () => {
    const mine = v("a", tries("b", 1800, [0, 4, 8]));
    expect(verdictOf(mine, v("b", [...tries("a", 2900, [0]), ...tries("a", 1500, [4, 8])]))!.state).toBe("other");
  });
  test("other tries, and tries against a third one, are left out", () => {
    const plain = tries("b", 1000, [0]).map(({ versus: _v, at: _a, ...t }) => t);
    expect(verdictOf(v("a", plain), v("b", tries("a", 1500, [0])))).toBeNull();
    expect(verdictOf(v("a", tries("c", 1000, [0])), v("b", tries("a", 1500, [0])))).toBeNull();
    const listed = (id: string, alg: string, times: AlgorithmAttempt[] = []) => ({ ...v(id, times), alg });
    const list = [
      listed("a", "R U R' U' R' F R2 U' R' U' R U R' F'"),
      // as the lists have them: one nobody would turn in front, and the own one written another way
      listed("x", "l b d' L' U' F U2 L' U' L' U L U' f' S M r u E U' R' z"),
      listed("own", "R U R' U' R' F R R U' R' U' R U R' F'"),
      listed("easy", "R2 U R2 U' R2 U' D R2 U' R2 U R2 D'"),
      listed("b", "R2 u R2 u' R2 F2 u' F2 u F2", plain),
      listed("c", "L' U' L U L F' L2 U L U L' U' L F", tries("a", 1, [0])),
    ];
    expect(othersOf(list, "a").map((o) => o.id)).toEqual(["c", "b", "easy", "x"]);
  });
});
