import "../../testSetup";
import { describe, expect, test } from "bun:test";
import { rng } from "../../testing/madeSolve";
import { haltText } from "./words";
import { haltsOf } from "./halts";
import type { F2lRow, PairRow } from "./rows";

/** 100 F2Ls of pairs of 8 turns in 20 cases; `stop`: how often, and after which turn. */
function solves(stop: (caseNo: number, r: ReturnType<typeof rng>) => { chance: number; after: number }, src: F2lRow["src"] = "solve", seed = 1): F2lRow[] {
  const r = rng(seed);
  return Array.from({ length: 100 }, (_, i) => ({
    id: String(i),
    at: i,
    src,
    pace: null,
    used: 32,
    good: 32,
    pairs: [1, 2, 3, 4].map((n): PairRow => {
      const c = Math.floor(r.next() * 20);
      const s = stop(c, r);
      return { n, slot: "FR", held: null, into: null, wait: 1, stop: false, lost: 0, kinds: [], lostInside: 0, used: 8, good: 8, ideal: 8, caseId: `F2L ${c}`, way: "", choice: null, corner: "top", edge: "top", hidden: null, turned: false, halt: r.next() < s.chance ? { after: s.after, ms: r.spread(800, 0.5) } : null };
    }),
  }));
}
const anywhere = (r: ReturnType<typeof rng>) => 1 + Math.floor(r.next() * 7);

describe("where the stops inside a pair are", () => {
  test("anywhere: no more is said than that", () => {
    for (let seed = 1; seed <= 20; seed++) expect(haltsOf(solves((_, r) => ({ chance: 0.35, after: anywhere(r) }), "solve", seed))?.where).toBe("mixed");
  });
  test("after the first turns: decide the whole pair first", () => {
    const h = haltsOf(solves((_, r) => ({ chance: 0.35, after: r.next() < 0.8 ? 2 : 6 })))!;
    expect(h.where).toBe("early");
    const t = haltText(h, 1240);
    expect(t.title).toBe("You stop inside your pairs for 1.2 s a solve, mostly within their first three turns.");
    expect(t.how).toEqual({ id: "pair-stop" });
  });
  test("before the last turns: turn it in one go", () => {
    const h = haltsOf(solves((_, r) => ({ chance: 0.35, after: r.next() < 0.8 ? 6 : 2 })))!;
    expect(h.where).toBe("late");
    expect(haltText(h, 1000).how).toEqual({ id: "pair-end" });
  });
  test("in some cases only: learn those, the dearest first", () => {
    const h = haltsOf(solves((c, r) => ({ chance: c < 3 ? 0.9 : 0.1, after: anywhere(r) })))!;
    expect(h.where).toBe("cases");
    expect(h.cases.map((c) => c.caseId).sort()).toEqual(["F2L 0", "F2L 1", "F2L 2"]);
    const t = haltText(h, 0);
    expect(t.title).toMatch(/^You stop inside some pairs, most of all F2L \d and F2L \d\.$/);
    expect(t.how).toEqual({ id: "pair-stop", kind: "f2l", name: h.cases[0].caseId });
    expect(t.counts).toMatch(/^In F2L \d you stopped \d+ times in \d+, in your other cases about once in 10\.$/);
  });
  test("the beat of the drill makes stops of its own, and a few pairs say nothing", () => {
    expect(haltsOf(solves(() => ({ chance: 1, after: 2 }), "drill"))).toBeNull();
    expect(haltsOf(solves(() => ({ chance: 1, after: 2 })).slice(0, 10))).toBeNull();
  });
});
