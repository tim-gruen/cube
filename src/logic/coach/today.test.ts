import { expect, test } from "bun:test";
import "../../testSetup";
import { rowOf } from "./rows";
import { computeFacts } from "../insights/facts";
import { refOf } from "../practice/howTo";
import { syntheticHistory } from "../../testing/syntheticHistory";
import { todayText } from "./today";
import type { PartId, SkillId, StoredBlock } from "./types";

const rows = syntheticHistory({ solves: 60, seed: 4, days: 6, plants: { pairWaitMs: 450 } }).solves.flatMap((s) => rowOf(computeFacts(s, undefined, null)!, s) ?? []).sort((a, b) => b.at - a.at);
const block = (skill: SkillId, part: PartId, x: Partial<StoredBlock> = {}) => ({ skill, part, how: refOf(skill), ...x }) as StoredBlock;

test("what you do, what it is at the goal, and what to do today", () => {
  expect(todayText(block("lookahead", "f2l_wait", { how: { id: "find-first" } }), "why", rows, 12).replaceAll("\u00a0", " ")).toMatch(/^You wait \d\.\d s before your pairs\. At 12 s it is about 1\.1 s\. Today: find the next pair before you turn\.$/);
});

test("every main subject has a sentence of its own, against a goal far away", () => {
  const all: [SkillId, PartId][] = [["cross", "cross"], ["first-pair", "f2l_wait"], ["first-corner", "f2l_wait"], ["two-pairs", "f2l_wait"], ["lookahead", "f2l_wait"], ["slots:moves", "f2l_wait"], ["slots:moves", "f2l_turn"], ["slots:all", "f2l_turn"], ["recog:oll", "oll_recog"], ["ll-flow", "oll_recog"], ["recog:pll", "pll_recog"], ["ll-flow:pll", "pll_recog"], ["clean", "mistakes"]];
  // everything takes three times as long
  const slow = rows.map((r) => ({ ...r, parts: Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [k, v * 3 + 500])) as typeof r.parts, pairs: r.pairs.map((p) => ({ ...p, look: p.look * 3 + 500, pause: p.pause * 3 + 500, moves: p.moves * 3 })), oll: { ...r.oll, look: r.oll.look * 3 + 900 }, pll: { ...r.pll, look: r.pll.look * 3 + 900 } }));
  const said = all.map(([skill, part]) => todayText(block(skill, part), "why", slow, 10).replaceAll("\u00a0", " "));
  for (const s of said) expect(s).toMatch(/^[A-Z][^.]*\d.*\. At 10 s it is about .*\. Today: [a-z].*[.?]$/);
  expect(new Set(said.map((s) => s.split(" At 10 s")[0])).size).toBeGreaterThanOrEqual(10);
});

test("at the goal there, or without a figure: the plan's own reason; and why this one today instead of the cue", () => {
  expect(todayText(block("lookahead", "f2l_wait"), "The reason.", rows.map((r) => ({ ...r, pairs: r.pairs.map((p) => ({ ...p, look: 100 })) })), 12)).toStartWith("The reason. Today: ");
  expect(todayText(block("slots:BR", "f2l_turn"), "The reason.", rows, 12)).toStartWith("The reason. Today: ");
  expect(todayText(block("cross", "cross", { intro: "We make it smaller." }), "why", rows, 10)).toMatch(/^We make it smaller\. /);
});
