/** Counted: 340 of the 1,703 algorithms of the app's F2L sets are too long, none of them the one the app shows for its case. */
import { expect, setDefaultTimeout, test } from "bun:test";
import "../../testSetup";
import type { AlgorithmCase } from "../../types/algorithm";
import { getSubgroupCases } from "../../services/algGroupRegistry";
import { algEffort } from "../crossCoach/algEffort";
import { getDefaultVariant } from "../algGroupConfig";
import type { PairSlot } from "../lookahead/turns";
import { SLOT_SUBGROUP } from "../solveCases";
import { longIn, longOnes, longText, toPractise } from "./long";

setDefaultTimeout(60_000);
const SLOTS = Object.entries(SLOT_SUBGROUP) as [PairSlot, string][];
const all = SLOTS.flatMap(([slot, sub]) => getSubgroupCases("f2l", sub).map((c) => ({ slot, sub, c, long: longOnes(c, slot) })));
const of = (slot: PairSlot, name: string) => all.find((x) => x.slot === slot && x.c.name === name)!;
const said = (slot: PairSlot, name: string, alg: string) => {
  const { c, long } = of(slot, name);
  const l = long.get(c.algList.find((v) => v.alg.replace(/[()]/g, "").replace(/\s+/g, " ").trim() === alg)!.id);
  return l ? longText(l) : null;
};

test("a fifth of the sets, never the one the app shows, and what is shown instead is shorter, easier and not long itself", () => {
  const marked = all.flatMap(({ c, long }) => [...long].map(([id, l]) => ({ c, v: c.algList.find((v) => v.id === id)!, l, long })));
  const n = all.reduce((a, x) => a + x.c.algList.length, 0);
  expect(marked.length / n).toBeGreaterThan(0.1);
  expect(marked.length / n).toBeLessThan(0.3);
  for (const { c, v, l, long } of marked) {
    expect(v.isDefault).toBe(false);
    expect(l.turns - l.enough).toBeGreaterThanOrEqual(2);
    expect(algEffort(v.alg)).toBeGreaterThan(algEffort(l.instead.alg));
    expect(long.has(l.instead.id)).toBe(false);
    expect(c.algList).toContain(l.instead);
  }
});
test("turns are not everything: a longer one that is as easy, or as common, is not marked", () => {
  expect(said("FR", "F2L 14", "U R U2 R' U R U2 R' U R U' R'")).toBe("11 turns, 7 are enough");
  expect(said("FR", "F2L 15", "R U2 R' U R U R' U R U' R'")).toBeNull();
  expect(said("FR", "F2L 8", "U' R U' M' U' R' U R U r'")).toBeNull();
});
test("somebody who has chosen a long one is still given the short one to practise, and it stays chosen", () => {
  for (const { sub, c, long } of all) {
    const id = [...long.keys()][0];
    if (!id) continue;
    const mine: AlgorithmCase = { ...c, algList: c.algList.map((v) => ({ ...v, isDefault: v.id === id })) };
    expect(getDefaultVariant(mine)!.id).toBe(id);
    expect(longIn("f2l", sub, mine).has(toPractise("f2l", sub, mine)!.id)).toBe(false);
  }
  expect(longIn("pll", undefined, of("FR", "F2L 14").c).size).toBe(0);
});
