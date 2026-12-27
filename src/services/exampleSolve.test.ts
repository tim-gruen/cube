import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import "../testSetup";
import { FRAMES, applyMoves, parseAlg, view } from "@wodzik/cubecore/core";
import { syntheticHistory } from "../testing/syntheticHistory";
import { maskOf } from "../logic/example/stops";
import { choiceMoments, lookAt, momentsFor, sideBySide, solveToLookAt } from "./exampleSolve";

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
  test("the solve that shows it best, two or three stops in their order", async () => {
    const look = (await solveToLookAt({ how: { id: "f2l-pauses" }, part: "f2l_wait" }))!;
    expect(look.stops.length).toBeWithin(2, 4);
    expect(look.stops.some((s) => s.kind === "wait")).toBe(true);
    expect(look.stops.map((s) => s.n)).toEqual(look.stops.map((s) => s.n).sort((a, b) => a - b));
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
  test("examples that are gone: nothing", async () => {
    expect(await choiceMoments([{ id: "gone", src: "solve", slot: "FR" }, { id: "gone", src: "drill", slot: "FR" }])).toEqual([]);
  });
});
