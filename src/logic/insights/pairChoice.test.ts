import "../../testSetup";
import { describe, expect, it } from "bun:test";
import type { PairEfficiency, PairOption } from "./pairEfficiency";
import { PAIR_CHOICE_GAP, PAIR_CHOICE_LOST, PAIR_EASY_MOVES, caseWords, optionCost, pairChoiceItems, pairChoices } from "./pairChoice";
import { pairMovesItems } from "./pairMovesItems";
import type { SolveFacts } from "./types";

const opt = (slot: string, caseId: string | null, cost: number | null, extra: Partial<PairOption> = {}): PairOption => ({
  slot,
  caseId,
  group: caseId === "F2L 3" || caseId === "F2L 4" ? "Free Pairs" : caseId ? "Disconnected Pairs" : null,
  trapped: caseId === null,
  stdAlgMoves: caseId ? cost : null,
  stdAlg: caseId ? "U R U' R'" : null,
  optimal: cost,
  optimalAlg: cost === null ? null : "R U R'",
  ...extra,
});

const pair = (unit: PairEfficiency["unit"], slot: string, caseId: string | null, std: number | null, used: number, others: PairOption[] = []): PairEfficiency => ({
  unit,
  slot,
  caseId,
  group: caseId ? "Disconnected Pairs" : null,
  trapped: caseId === null,
  movesUsed: used,
  optimal: std ?? used,
  optimalAlg: "R U R'",
  stdAlgMoves: std,
  stdAlg: std === null ? null : "U R U' R'",
  excess: used - (std ?? used),
  flag: false,
  others,
});

// Pair 1: BL (an 8-move case) while BR was a free 4-move pair; BR later an 8-move case.
const lostEasy = [
  pair("f2l-1", "BL", "F2L 21", 8, 8, [opt("BR", "F2L 3", 4), opt("FR", "F2L 7", 8), opt("FL", "F2L 9", 9)]),
  pair("f2l-2", "FR", "F2L 7", 8, 8, [opt("BR", "F2L 22", 8), opt("FL", "F2L 9", 9)]),
  pair("f2l-3", "FL", "F2L 9", 9, 9, [opt("BR", "F2L 22", 8)]),
  pair("f2l-4", "BR", "F2L 22", 8, 9),
];

const facts = {
  units: lostEasy.map((p, i) => ({ id: p.unit, moves: p.movesUsed, turnMs: p.movesUsed * 100, startMove: i * 10, endMove: i * 10 + 9 })),
} as unknown as SolveFacts;

describe("pairChoices", () => {
  it("an easy pair left and lost: marked and flagged, with what it became", () => {
    const c = pairChoices(lostEasy);
    expect(c[0]).toMatchObject({ unit: "f2l-1", slot: "BL", chosenCost: 8, easierCost: 4, lost: 4, flag: true });
    expect(c[0]!.easier!.slot).toBe("BR");
    expect(c[0]!.later).toEqual({ unit: "f2l-4", caseId: "F2L 22", cost: 8, movesUsed: 9 });
    // later pairs had no easy pair open
    expect(c.slice(1).map((x) => x?.easier ?? null)).toEqual([null, null, null]);
    expect(c[3]).toBeNull(); // the last pair: nothing else open
  });

  it("an easy pair that stayed easy: marked, no ✗ (order alone is no mistake)", () => {
    const stayed = lostEasy.map((p) => (p.unit === "f2l-4" ? { ...p, caseId: "F2L 3", stdAlgMoves: 4, movesUsed: 4 } : p));
    const c = pairChoices(stayed)[0]!;
    expect(c.easier?.slot).toBe("BR");
    expect(c.lost).toBe(0);
    expect(c.flag).toBe(false);
    expect(pairChoiceItems(null, facts, stayed)).toEqual([]);
  });

  it("thresholds: the gap, the easy case's size, a stuck piece, the chosen pair's own moves", () => {
    const at = (chosenStd: number, chosenUsed: number, easy: PairOption) =>
      pairChoices([pair("f2l-1", "BL", "F2L 21", chosenStd, chosenUsed, [easy]), pair("f2l-2", easy.slot, "F2L 22", 9, 9)])[0]!;
    expect(at(4 + PAIR_CHOICE_GAP, 9, opt("BR", "F2L 3", 4)).flag).toBe(true);
    expect(at(4 + PAIR_CHOICE_GAP - 1, 9, opt("BR", "F2L 3", 4)).easier).toBeNull();
    expect(at(12, 12, opt("BR", "F2L 9", PAIR_EASY_MOVES + 1)).easier).toBeNull();
    expect(at(12, 12, opt("BR", null, 3)).easier).toBeNull(); // stuck: not an easy, visible pair
    // a 12-move case done in 6: no costly pick
    expect(at(12, 6, opt("BR", "F2L 3", 4)).easier).toBeNull();
    // got dearer by less than PAIR_CHOICE_LOST: no ✗
    const small = pairChoices([pair("f2l-1", "BL", "F2L 21", 8, 8, [opt("BR", "F2L 3", 4)]), pair("f2l-2", "BR", "F2L 9", 4 + PAIR_CHOICE_LOST - 1, 9)])[0]!;
    expect(small.flag).toBe(false);
  });

  it("results stored before the choice (no others): nothing", () => {
    expect(pairChoices(lostEasy.map(({ others: _, ...p }) => p))).toEqual([null, null, null, null]);
  });

  it("costs and words", () => {
    expect(optionCost({ stdAlgMoves: null, optimal: 6 })).toBe(6);
    expect(optionCost({ stdAlgMoves: 8, optimal: 6 })).toBe(8);
    expect(caseWords({ caseId: "F2L 3", group: "Free Pairs" })).toBe("F2L 3, a free pair");
    expect(caseWords({ caseId: null, trapped: true })).toBe("a piece stuck in another slot");
  });
});

describe("pairChoiceItems", () => {
  it("one ✗, in human terms, with a drill of the open pairs from there", () => {
    const items = pairChoiceItems(null, facts, lostEasy);
    expect(items).toHaveLength(1);
    const it0 = items[0];
    expect(it0).toMatchObject({ id: "pair:choice:f2l-1", kind: "bad", unit: "f2l-1", ms: 400, title: "Pair 1: BL first — BR was a 4-move pair" });
    expect(it0.evidence).toBe(
      "At the start of pair 1, BR was F2L 3, a free pair — 4 moves (U R U' R'). You solved BL first: F2L 21, a split pair, in 8 moves. " +
        "By pair 4, BR had become F2L 22 — 8 moves (you took 9). Look for an easy pair before starting a harder one."
    );
    expect(it0.drill).toEqual({ type: "trainer", trainer: "f2l", stage: "f2l-1", slots: ["BL", "BR", "FR", "FL"] });
  });

  it("at most one per solve: the costliest", () => {
    const two = [
      pair("f2l-1", "BL", "F2L 21", 8, 8, [opt("BR", "F2L 3", 4), opt("FR", "F2L 4", 3)]),
      pair("f2l-2", "FL", "F2L 9", 9, 9, [opt("BR", "F2L 22", 8), opt("FR", "F2L 7", 12)]),
      pair("f2l-3", "BR", "F2L 22", 8, 8, [opt("FR", "F2L 7", 12)]),
      pair("f2l-4", "FR", "F2L 7", 12, 12),
    ];
    const items = pairChoiceItems(null, facts, two);
    expect(items.map((x) => x.id)).toEqual(["pair:choice:f2l-1"]);
    expect(items[0].title).toBe("Pair 1: BL first — FR was a 3-move pair");
  });

  it("appended after the pair move items; an unrecognised pair's move item trains that pair from where it started", () => {
    const withStuck = lostEasy.map((p) => (p.unit === "f2l-3" ? { ...p, caseId: null, trapped: true, stdAlgMoves: null, optimal: 4, movesUsed: 9, excess: 5, flag: true } : p));
    const items = pairMovesItems(null, facts, withStuck);
    expect(items.map((x) => x.id)).toEqual(["pair:moves:f2l-3", "pair:choice:f2l-1"]);
    expect(items[0].drill).toEqual({ type: "trainer", trainer: "f2l", stage: "f2l-3", slot: "FL" });
  });
});
