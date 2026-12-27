import { expect, test } from "bun:test";
import { syntheticF2ls } from "../../testing/syntheticF2l";
import type { TrainerAttempt } from "../../types/trainer";
import { rawOfDrill } from "./read";
import { type InsideStop, type PairStops, evenLimit, judgeStops, readStops, stopTrend } from "./stops";
import { markText, missedF2l, resultText, stopFact, trendText } from "./words";

/** The same turns with a wait of one's own before each (ms). */
const paced = (a: TrainerAttempt, wait: (i: number) => number): TrainerAttempt => {
  let t = 0;
  return { ...a, type: "f2l", rotations: [], moves: a.moves.map((m, i) => ({ ...m, relativeMs: (t += i ? wait(i) : 0), timestamp: t })) };
};
const made = syntheticF2ls({ tries: 6, miss: 0, seed: 4 }).map((m) => m.attempt);
const stops = (a: TrainerAttempt) => readStops(rawOfDrill(a)!)!;
/** For every turn: what a stop of 1.5 s before it is. Null: the wait before a pair. */
const everywhere = (a: TrainerAttempt) => a.moves.slice(1).map((_, k) => ({ i: k + 1, s: stops(paced(a, (i) => (i === k + 1 ? 1500 : 150))) }));

test("a wait before a pair is no stop, one after any of its turns is, and in that pair", () => {
  for (const a of made.slice(0, 3)) {
    const all = everywhere(a);
    const before = all.filter(({ s }) => !s.stops.length);
    // before the pairs after the first one (the first turn of all has nothing before it)
    expect(before.length).toBe(stops(paced(a, () => 150)).of - 1);
    for (const { s } of before) expect(s.longestMs).toBe(150);
    const [cuts, inside] = [before.map((x) => x.i), all.filter(({ s }) => s.stops.length)];
    for (const { i, s } of inside) {
      expect(s.stops).toHaveLength(1);
      expect(s.stops[0]).toMatchObject({ ms: 1500, pair: 1 + cuts.filter((c) => c < i).length });
    }
  }
});

test("what kind: only the top was turned, or it was about to go in", () => {
  let tops = 0;
  const near: string[] = [];
  for (const a of made) {
    const top = rawOfDrill(a)!.frame.face.U;
    const all = everywhere(a);
    const cuts = [0, ...all.filter(({ s }) => !s.stops.length).map((x) => x.i), a.moves.length];
    for (const { i, s } of all) {
      if (!s.stops.length) continue;
      const k = s.stops[0].pair;
      const onlyTop = a.moves.slice(cuts[k - 1], i).every((m) => m.move[0] === top);
      expect(s.stops[0].kind === "top").toBe(onlyTop);
      if (onlyTop) tops++;
      // (a half turn is two moves)
      else if (cuts[k] - i <= 3 && i > cuts[k - 1]) near.push(s.stops[0].kind);
    }
  }
  expect(tops).toBeGreaterThan(5);
  expect(new Set(near)).toEqual(new Set(["insert"]));
});

test("no hurry is needed, but every turn made slowly does not pass", () => {
  const mark = { max: 600, even: evenLimit(180) };
  const [a] = made;
  const verdict = (wait: (i: number) => number) => judgeStops(stops(paced(a, wait)), mark);
  // at half the speed of one's solves, with all the time there is before the pairs
  const cuts = everywhere(a).filter(({ s }) => !s.stops.length).map((x) => x.i);
  expect(verdict((i) => (cuts.includes(i) ? 12_000 : 350))).toBe("passed");
  expect(verdict(() => 500)).toBe("slow");
  expect(verdict((i) => (i === 2 ? 1500 : 500))).toBe("stopped");
  expect([evenLimit(null), evenLimit(100), evenLimit(230), evenLimit(290)]).toEqual([400, 400, 500, 500]);
});

const mark = { mark: "stops" as const, max: 600, even: 400 };
const stop = (over: Partial<InsideStop> = {}): InsideStop => ({ pair: 2, slot: "FR", ms: 1200, kind: "top", ...over });
const tried = (stops: InsideStop[], over: Partial<PairStops> = {}) => ({ timeMs: 9000, moveCount: 30, isDNF: false, pairStops: { longestMs: Math.max(350, ...stops.map((s) => s.ms)), evenMs: 200, of: 4, stops, ...over } });
const colours = () => "green-red";

test("the words: the longest stop, which pair, and what it was", () => {
  expect(markText(mark)).toBe("No stop over 0.6\u00a0s inside a pair. Look as long as you like before its first turn, then turn it evenly.");
  expect(resultText(tried([]), mark)).toEqual({ big: "0.3\u00a0s".replace("0.3", (0.35).toFixed(1)), passed: true, why: "Passed. That was your longest stop inside a pair." });
  expect(stopFact(tried([]), mark, colours)).toBeNull();
  expect(resultText(tried([stop()]), mark)).toMatchObject({ big: "1.2\u00a0s", passed: false, why: "Not passed, 0.6\u00a0s over 0.6\u00a0s." });
  expect(stopFact(tried([stop()]), mark, colours)).toBe("You stopped in the second pair, green-red. You turned the top, then looked.");
  expect(stopFact(tried([stop(), stop({ pair: 4, ms: 1500, kind: "insert" })]), mark, colours)).toBe("You stopped in the last pair, green-red. It was just before the pair went in. One more pair had a stop too.");
  const slow = tried([], { evenMs: 520, longestMs: 580 });
  expect([resultText(slow, mark).passed, resultText(slow, mark).why]).toEqual([false, "Not passed. That is each of your turns, too slow to show a stop."]);
  expect(stopFact(slow, mark, colours)).toContain("Look longer before the first turn");
  expect(missedF2l(tried([stop()]), mark)).toBe(true);
  // not read: nothing is claimed
  expect(resultText({ ...tried([]), pairStops: undefined }, mark).passed).toBeNull();
});

test("what the stops have in common is said after every fourth try, when most of them do", () => {
  const top = tried([stop()]);
  const other = tried([stop({ kind: "middle" })]);
  expect(trendText([top, top, top], mark)).toBeNull();
  expect(trendText([top, top, top, other], mark)).toBe("3 of 4 stops so far came after you had turned the top. Decide where the pair goes before that turn.");
  expect(trendText([top, top, top, tried([])], mark)).toBe("All 3 stops so far came after you had turned the top. Decide where the pair goes before that turn.");
  expect(trendText([top, top, other, other], mark)).toBeNull();
  // two are chance, and one under the mark is none
  expect(stopTrend([top, top], 600)).toBeNull();
  expect(stopTrend([top, top, top], 1300)).toBeNull();
});
