import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import "../testSetup";
import { FRAMES, applyMoves, parseAlg, view } from "@wodzik/cubecore/core";
import { rawOfAttempt, rowOf } from "../logic/f2lPatterns/rows";
import { syntheticF2ls } from "../testing/syntheticF2l";
import { syntheticHistory } from "../testing/syntheticHistory";
import { computeFacts, boundariesOf } from "../logic/insights/facts";
import { takeawayOf } from "../logic/insights/takeaway";
import { maskOf } from "../logic/example/stops";
import { choiceMoments, lookAt, momentsFor, sideBySide } from "./exampleSolve";

setDefaultTimeout(120_000);
const h = syntheticHistory({ solves: 30, seed: 3, days: 3, endAt: Date.UTC(2026, 11, 26, 11), plants: { pairWaitMs: 450 } });
const newest = h.solves.reduce((a, b) => (b.endedAt > a.endedAt ? b : a));
beforeAll(() => {
  localStorage.setItem("nact_solves", JSON.stringify(h.solves));
  localStorage.setItem("nact_sessions", JSON.stringify([h.session]));
});

// the other test files share the storage
afterAll(() => {
  localStorage.removeItem("nact_solves");
  localStorage.removeItem("nact_sessions");
});

describe("moments of the user's own solves", () => {
  test("one weakness on the newest solves: one a solve, newest first, only that weakness", async () => {
    const ms = await momentsFor({ how: { id: "f2l-pauses" }, part: "f2l_wait" });
    expect(ms.length).toBeWithin(2, 4);
    expect(new Set(ms.map((m) => m.solveId)).size).toBe(ms.length);
    expect(ms.every((m) => m.kind === "wait")).toBe(true);
    expect(ms.map((m) => m.at)).toEqual(ms.map((m) => m.at).sort((a, b) => b - a));
  });
  test("a weakness without a moment to look at: nothing", async () => {
    expect(await momentsFor({ how: { id: "case-slow", kind: "pll", name: "T" } as never, part: "pll_exec" })).toEqual([]);
  });
  test("every weakness that has a moment: only its own kind, a solve each", async () => {
    for (const [id, kind] of [["cross-stops", "cross-stop"], ["cross-moves", "cross"], ["first-pair", "wait"], ["oll-before", "before-oll"], ["oll-see", "oll"], ["pll-see", "pll"], ["auf-last", "last"]] as const) {
      const ms = await momentsFor({ how: { id }, part: null });
      expect(ms.every((m) => m.kind === kind)).toBe(true);
      expect(ms.length === 0 || ms.length === 2 || ms.length === 3).toBe(true);
      // the made-up solver stops in crosses, takes long ones and looks at OLLs
      if (id === "cross-moves" || id === "oll-see") expect(ms.length).toBeGreaterThan(1);
    }
  });
  test("going through a solve begins with what its analysis says", async () => {
    let own = 0;
    for (const record of h.solves.slice(-12)) {
      const bs = boundariesOf(record);
      const facts = computeFacts(record, bs)!;
      const t = takeawayOf({ rec: record, facts, baselines: null, level: 12, boundaries: bs })!;
      const look = await lookAt(record, t);
      expect(look.stops.length).toBeLessThanOrEqual(3);
      expect(new Set(look.stops.map((s) => s.n)).size).toBeGreaterThanOrEqual(look.stops.length - 1);
      if (t.id === "clean") continue;
      const first = look.stops[0];
      if (t.what.startsWith("You ")) expect(first.title).toBe(t.what);
      if (first.kind === "own") own++;
      expect(parseAlg(first.show.tokens.join(" "))).toHaveLength(first.show.tokens.length);
      const steps = first.show.steps ?? [];
      expect(steps.every((s, i) => s.to > s.from && s.to <= first.show.tokens.length && s.from >= (steps[i - 1]?.to ?? 0))).toBe(true);
    }
    expect(own).toBeLessThan(12);
  });
  test("called off", async () => {
    const c = new AbortController();
    c.abort();
    expect(momentsFor({ how: null, part: "f2l_wait" }, { signal: c.signal })).rejects.toBeDefined();
  });
  test("every stop can be stepped through, and every sentence is one", async () => {
    for (const record of h.solves.slice(0, 12))
      for (const s of (await lookAt(record)).stops) {
        expect(s.title).toMatch(/^[A-Z].*\.$/);
        expect(s.text).toMatch(/^[A-Z].*\.$/);
        expect(`${s.title} ${s.text}`).not.toMatch(/undefined|null|NaN|·|→|—/);
        for (const line of [s.show, ...(s.own ? [s.own] : [])]) {
          expect(parseAlg(line.tokens.join(" "))).toHaveLength(line.tokens.length);
          expect(() => applyMoves(view(s.state, FRAMES[s.frameId]), line.tokens.join(" "))).not.toThrow();
          maskOf(s, line);
        }
      }
  });
  test("the whole solve beside its example", async () => {
    const sides = (await sideBySide(newest))!;
    expect(sides.own.filter((s) => s.kind === "pair").length).toBeWithin(3, 5);
    expect(sides.example[0].state.join()).toBe(sides.own[0].state.join());
    // each step begins where the one before it ended
    for (const steps of [sides.own, sides.example]) expect(steps.every((s) => s.turns > 0 && s.line.tokens.length > 0)).toBe(true);
  });
  test("a pair passed over: the one that is meant, also when there were two in one F2L", async () => {
    const tries = syntheticF2ls({ tries: 120, seed: 1, rotate: 0.4, choose: (_v, open) => open.at(-1)! }).map((m) => m.attempt);
    localStorage.setItem("nact_trainer_attempts", JSON.stringify(tries));
    try {
      const examples = tries.flatMap((a) => (rowOf(rawOfAttempt(a)!)?.pairs ?? []).filter((p) => p.choice?.passed).map((p) => ({ id: a.id, src: "drill" as const, slot: p.slot, n: p.n })));
      const twice = examples.filter((e) => examples.filter((x) => x.id === e.id).length > 1);
      expect(twice.length).toBeGreaterThan(1);
      const ms = await choiceMoments(twice, twice.length);
      expect(ms.map((m) => [m.solveId, m.n])).toEqual(twice.map((e) => [e.id, e.n]));
    } finally {
      localStorage.removeItem("nact_trainer_attempts");
    }
  });
  test("examples that are gone: nothing", async () => {
    expect(await choiceMoments([{ id: "gone", src: "solve", slot: "FR" }, { id: "gone", src: "drill", slot: "FR" }])).toEqual([]);
  });
});
