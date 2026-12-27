import { expect, test } from "bun:test";
import { judgedTime } from "./judged";

test("a time never reads as the other side of its mark", () => {
  expect(judgedTime(1234, 900)).toBe("1.2 s");
  expect(judgedTime(940, 900)).toBe("0.94 s");
  expect(judgedTime(901, 900)).toBe("0.91 s");
  expect(judgedTime(900, 900)).toBe("0.9 s");
  expect(judgedTime(404, 400)).toBe("0.41 s");
  for (const mark of [400, 900, 950, 1500])
    for (let ms = 100; ms < 2500; ms++) expect(Number(judgedTime(ms, mark).slice(0, -2)) * 1000 > mark + 1e-6).toBe(ms > mark);
});
