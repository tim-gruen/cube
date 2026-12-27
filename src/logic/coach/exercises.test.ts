import { expect, test } from "bun:test";
import { blockName, exerciseName } from "./exercises";
import type { SkillId } from "./types";

test("every exercise of the coach has one of six names", () => {
  const skills: [SkillId, string][] = [
    ["cross", "Cross and first pair"],
    ["first-corner", "Cross and first pair"],
    ["first-edge", "Cross and first pair"],
    ["first-pair", "Cross and first pair"],
    ["two-pairs", "Cross and first pair"],
    ["lookahead", "Finding pairs"],
    ["slots:moves", "Shorter pairs"],
    ["slots:BR+BL", "Shorter pairs"],
    ["f2l-cases", "Shorter pairs"],
    ["drill:f2l:F2L 4", "Shorter pairs"],
    ["recog:oll", "Seeing the last layer"],
    ["recog:pll", "Seeing the last layer"],
    ["alike:pll:Ja+Jb", "Seeing the last layer"],
    ["ll-flow", "Seeing the last layer"],
    ["ll-flow:pll", "Seeing the last layer"],
    ["last-turn", "Seeing the last layer"],
    ["drill:pll:T", "One algorithm"],
    ["fix:oll:OLL 21", "One algorithm"],
    ["learn:oll:OLL 44", "One algorithm"],
    ["turns:R U' R'", "One algorithm"],
    ["clean", "Solves with one task"],
    ["solves:first_pair", "Solves with one task"],
  ];
  for (const [skill, name] of skills) expect([skill, exerciseName(skill)]).toEqual([skill, name as never]);
});

test("solves without a task are just solves", () => {
  expect(exerciseName("solves")).toBeNull();
  expect(exerciseName("solves:warm-up")).toBeNull();
  expect(blockName({ skill: "solves", title: "5 solves, loose and easy" })).toBe("5 solves");
  expect(blockName({ skill: "lookahead", title: "10 F2Ls, one turn a beat" })).toBe("Finding pairs");
});
