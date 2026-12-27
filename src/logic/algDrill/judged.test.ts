import { expect, test } from "bun:test";
import { judgedTime, markTime, overTime } from "./judged";
import { DEFAULT_PASS_MARK, verdict } from "../crossTraining/passMark";
import { resultText } from "../f2lDrills/words";
import { fact } from "../lookahead/words";
import type { TrainerAttempt } from "../../types/trainer";

const num = (s: string) => Math.round(parseFloat(s) * 1000);

test("in tenths, and in hundredths beside its mark", () => {
  expect(judgedTime(1234, 900)).toBe("1.2 s");
  expect(judgedTime(940, 900)).toBe("0.94 s");
  expect(judgedTime(901, 900)).toBe("0.91 s");
  expect(judgedTime(900, 900)).toBe("0.9 s");
  expect(judgedTime(404, 400)).toBe("0.41 s");
  expect(judgedTime(1480, 1500)).toBe("1.48 s");
  expect(judgedTime(1499, 1500)).toBe("1.49 s");
  expect(markTime(1500)).toBe("1.5 s");
  expect(markTime(1850)).toBe("1.85 s");
  expect(overTime(1530, 1500)).toBe("0.03 s");
  expect(overTime(1800, 1500)).toBe("0.3 s");
});

test("no time reads as its mark or as the other side of it, whatever the mark", () => {
  for (let mark = 0; mark <= 4000; mark += 50)
    for (let ms = 0; ms < mark + 1500; ms++) {
      const shown = num(judgedTime(ms, mark));
      if (Math.sign(shown - num(markTime(mark))) !== Math.sign(ms - mark)) throw new Error(`${ms} against ${mark}: ${judgedTime(ms, mark)}`);
      if (ms > mark && !(num(overTime(ms, mark)) > 0)) throw new Error(`${ms} over ${mark}: ${overTime(ms, mark)}`);
    }
});

test("every drill says it by that rule", () => {
  const max = 1500;
  for (let ms = 1300; ms <= 1700; ms++) {
    const side = Math.sign(ms - max);
    const f2l = resultText({ timeMs: ms, moveCount: 8, isDNF: false } as TrainerAttempt, { mark: "time", max });
    expect([f2l.passed, Math.sign(num(f2l.big) - max)]).toEqual([ms <= max, side]);
    const pair = verdict({ trainMode: "plan", moves: [], optimalLength: 5, overhead: 0, moveCount: 8, isDNF: false, frameId: "D-F", firstPair: { slot: "FR", waitMs: ms, maxWaitMs: max } } as unknown as TrainerAttempt, DEFAULT_PASS_MARK);
    expect([pair.passed, Math.sign(num(/started ([\d.]+)/.exec(pair.why)![1]) - max)]).toEqual([ms <= max, side]);
  }
});

test("fewer turns than good solutions take is said as the good thing it is", () => {
  const say = (turns: number, needed: number | null) => fact({ why: null, turns, needed } as unknown as Parameters<typeof fact>[0]);
  expect(say(18, 23)).toBe("18 turns, 5 fewer than good solutions usually take.");
  expect(say(23, 23)).toBe("23 turns, no more than good solutions take.");
  expect(say(30, 23)).toBe("30 turns, about 23 needed.");
  expect(say(18, null)).toBe("18 turns.");
});
