import { expect, test } from "bun:test";
import { exerciseKind } from "./names";
import type { SkillId } from "./types";

test("every exercise has a picture of its kind", () => {
  const kinds: [SkillId, string][] = [["cross", "cross"], ["first-edge", "cross"], ["two-pairs", "cross"], ["lookahead", "pairs"], ["slots:BL", "pairs"], ["f2l-cases", "pairs"], ["drill:pll:T", "algorithm"], ["learn:oll:OLL 44", "algorithm"], ["turns:R U R'", "turning"], ["last-turn", "last-layer"], ["ll-flow:pll", "last-layer"], ["alike:pll:Ja+Jb", "last-layer"], ["solves:warm-up", "solve"], ["clean", "solve"]];
  for (const [skill, kind] of kinds) expect(exerciseKind({ skill })).toBe(kind as never);
});
