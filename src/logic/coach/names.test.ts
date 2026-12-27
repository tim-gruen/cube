import { expect, test } from "bun:test";
import { exerciseName, exerciseNames } from "./names";
import type { SkillId } from "./types";

test("every drill has one of six names", () => {
  const of = (...skills: SkillId[]) => exerciseNames(skills.map((skill) => ({ skill })));
  expect(of("cross", "first-corner", "first-edge", "first-pair", "two-pairs")).toEqual(["Cross and first pair"]);
  expect(of("lookahead")).toEqual(["Finding pairs"]);
  expect(of("slots:moves", "slots:BL", "slots:BR+BL", "slots:all", "f2l-cases")).toEqual(["Shorter pairs"]);
  expect(of("recog:oll", "recog:pll", "ll-flow", "ll-flow:pll", "alike:pll:Ja+Jb", "last-turn")).toEqual(["Seeing the last layer"]);
  expect(of("drill:pll:T", "drill:f2l:F2L 4", "learn:oll:OLL 44", "fix:pll:Ga", "turns:R U")).toEqual(["One algorithm"]);
  expect(of("solves:f2l_flow", "solves:clean", "clean")).toEqual(["Solves with one task"]);
  expect(exerciseName({ skill: "solves:warm-up" })).toBe("Warm up");
});
