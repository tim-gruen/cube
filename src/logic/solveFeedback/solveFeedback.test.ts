import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { type HistoryOptions, syntheticHistory } from "../../testing/syntheticHistory";
import { computeFacts } from "../insights/facts";
import type { SolveFacts } from "../insights/types";
import { ADVICE, cueOf } from "./advice";
import { atLeast, type Count, countTopics, needed, TOPICS, WINDOW } from "./patterns";
import { forgetGoal, remember, type SaidMemory, type Say, sayWords, whatToSay } from "./say";
import { changes, sittingLength, standing, summarise } from "./session";

/** Oldest first. */
const factsFor = (o: HistoryOptions): SolveFacts[] => syntheticHistory({ solves: 150, days: 8, fromMs: 14900, toMs: 14900, ...o }).solves.map((s) => computeFacts(s)!);
/** What the page would have said, solve by solve. */
function listen(facts: SolveFacts[]): (Say & { i: number })[] {
  let memory: SaidMemory = {};
  const out: (Say & { i: number })[] = [];
  facts.forEach((f, i) => {
    const recent = facts.slice(Math.max(0, i - 60), i + 1).reverse();
    const s = whatToSay(countTopics(recent), memory, recent.map((x) => x.endedAt));
    if (!s) return;
    memory = remember(memory, s.topic, f.endedAt, s.kind === "gone");
    out.push({ ...s, i });
  });
  return out;
}

describe("patterns", () => {
  it("counts that luck does not reach", () => {
    expect(atLeast(0, 12, 0.3)).toBeCloseTo(1, 10);
    expect(atLeast(12, 12, 0.5)).toBeCloseTo(1 / 4096, 10);
    for (const t of TOPICS) expect(atLeast(needed(t.base), WINDOW, t.base)).toBeLessThan(0.0005);
  });
  it("a solver without a weakness is told nothing, and is over the marks no more often than BASE_RATE says", () => {
    const all = [7, 8, 9].map((seed) => factsFor({ seed }));
    for (const facts of all) expect(listen(facts)).toEqual([]);
    const flat = all.flat();
    for (const c of countTopics(flat)) {
      const t = TOPICS.find((x) => x.id === c.topic)!;
      expect(flat.filter((f) => (t.value(f) ?? 0) > c.mark).length / flat.length).toBeLessThan(t.base + 0.02);
    }
  }, 120_000);
  it("a planted wait is found within some fifteen solves, and said about once", () => {
    const said = listen(factsFor({ seed: 11, plants: { firstPairMs: 800 } }));
    expect(said[0]).toMatchObject({ topic: "first_pair", kind: "new" });
    expect(said[0].i).toBeLessThan(25);
    expect(said.length).toBeLessThanOrEqual(3);
    expect(sayWords(said[0]).what).toMatch(/^You waited over \d\.\d s between the cross and the first pair in \d+ of your last 12 solves\.$/);
  }, 120_000);
  it("trained away: it says so", () => {
    const said = listen(factsFor({ seed: 12, plants: { firstPairMs: 900 }, later: { from: 0.5, plants: {} } }));
    expect(said.map((s) => s.kind)).toContain("gone");
    expect(said.at(-1)!.kind).toBe("gone");
  }, 120_000);
  it("'mostly' only of what is over half of the mistakes", () => {
    const facts = factsFor({ seed: 11, solves: 12 });
    const of = (...kinds: string[]) => countTopics(facts.map((f, i) => ({ ...f, mistakes: kinds[i] ? [{ kind: kinds[i], ms: 900, unit: f.units.find((u) => u.group === "f2l")!.id }] : [] }) as unknown as SolveFacts)).find((c) => c.topic === "mistake")!;
    expect(of("misslot", "misslot", "misslot", "misslot", "misslot", "pairBroken", "twisted").detail).toBe("mostly pairs put into the wrong slot");
    // five of eleven: the most frequent, not most of them
    const five = of("misslot", "misslot", "misslot", "misslot", "misslot", "pairBroken", "pairBroken", "pairBroken", "twisted", "twisted", "twisted");
    expect(five.how.id).toBe("wrong-slot");
    expect(five.detail).toBe("most of all pairs put into the wrong slot");
    expect(of("misslot", "misslot", "pairBroken", "twisted", "undo").how.id).toBe("mistakes-mixed");
  });
  it("says nothing before there are twelve solves", () => {
    expect(countTopics(factsFor({ seed: 11, solves: 11, plants: { firstPairMs: 900 } }))).toEqual([]);
  });
});

describe("what was said stays said", () => {
  const times = Array.from({ length: 60 }, (_, i) => 1000 - i);
  const c = (x: Partial<Count>): Count => ({ topic: "oll_look", how: { id: "oll-see" }, count: 8, mark: 1100, isPattern: true, inNewest: true, usual: 8, ...x });
  it("only after a solve that shows it", () => {
    expect(whatToSay([c({})], {}, times)?.kind).toBe("new");
    expect(whatToSay([c({ inNewest: false })], {}, times)).toBeNull();
  });
  it("quiet at the same rate; again when more, less or gone", () => {
    const m: SaidMemory = { oll_look: { gone: false, at: 900 } };
    expect(whatToSay([c({ count: 10 })], m, times)).toBeNull();
    expect(whatToSay([c({ count: 12, usual: 6 })], m, times)?.kind).toBe("more");
    expect(whatToSay([c({ count: 3, usual: 10, inNewest: false })], m, times)?.kind).toBe("less");
    expect(whatToSay([c({ count: 1, usual: 8, inNewest: false, isPattern: false })], m, times)?.kind).toBe("gone");
  });
  it("never within the same twelve solves, and no two topics in a row", () => {
    expect(whatToSay([c({ count: 1, usual: 9, inNewest: false })], { oll_look: { gone: false, at: 992 } }, times)).toBeNull();
    expect(whatToSay([c({})], { first_pair: { gone: false, at: 998 } }, times)).toBeNull();
  });
  it("after a focus set about it, it may be said again", () => {
    const m: SaidMemory = { oll_look: { gone: false, at: 999 }, first_pair: { gone: false, at: 900 } };
    expect(forgetGoal(m, "last_layer")).toEqual({ first_pair: { gone: false, at: 900 } });
  });
});

describe("the session's summary", () => {
  const steady = factsFor({ seed: 21, solves: 100 }).reverse();
  const f2lWorse = factsFor({ seed: 22, solves: 100, later: { from: 0.88, plants: { pairWaitMs: 500 } } }).reverse();
  it("names the part that moved and the goal that trains it", () => {
    expect(changes(f2lWorse, 12).map((x) => x.part)).toContain("f2l_wait");
    const s = summarise(f2lWorse, 12, null, false);
    expect(s.lead).toMatch(/^Your last 12 solves average \d+\.\d\d\.$/);
    expect(s.what).toMatch(/^Against the 50 before, you waited \d\.\d s more in F2L\.$/);
    expect(s.goal).toBe("f2l_stops");
  });
  it("what got worse comes with something to do", () => expect(summarise(f2lWorse, 12, null, false).next).toBe(cueOf(ADVICE.f2l_wait.how)));
  it("nothing changed: it says that", () => {
    expect(changes(steady, 12)).toEqual([]);
    expect(summarise(steady, 12, null, false).what).toBe("No clear change against the 50 before.");
    expect(summarise(steady, 14, null, true).lead).toStartWith("Last time: 14 solves, average ");
  });
  it("what stands out leads to its set, unless it was named already", () => {
    const facts = factsFor({ seed: 23, solves: 40, plants: { firstPairMs: 900 } }).reverse();
    const f = standing(facts)!;
    expect(f).toMatchObject({ id: "first_pair", goal: "first_pair" });
    expect(summarise(facts, 12, f, false)).toMatchObject({ goal: "first_pair", finding: "first_pair" });
    expect(standing(facts, ["first_pair"])).toBeNull();
  });
  it("a sitting ends with half an hour's break", () => {
    const at = (min: number) => ({ endedAt: min * 60_000, timeMs: 15_000 });
    expect(sittingLength([at(100), at(99), at(98), at(60), at(59)])).toBe(3);
    expect(sittingLength([])).toBe(0);
  });
});
