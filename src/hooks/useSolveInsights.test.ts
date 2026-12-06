import "../testSetup";
import { afterEach, describe, expect, it } from "bun:test";
import { addSolveInsights, primeInsights, recordBestMs, stopBackfill } from "./useSolveInsights";
import { populationOf } from "../logic/insights/facts";
import { clearFacts, getFacts } from "../services/insightStore";
import { solves } from "../logic/insights/testFixtures";
import type { StoredSession } from "../types/solve";

const session = (id: string, extra: Partial<StoredSession> = {}) => ({ id, name: id, createdAt: 0, ...extra }) as StoredSession;
const wait = () => new Promise((r) => setTimeout(r, 5));

describe("insight history glue", () => {
  afterEach(() => {
    stopBackfill();
    clearFacts();
  });

  it("a move-count-only session's new solve gets no facts (N5)", () => {
    const r = { ...solves.s13, sessionId: "mc" };
    expect(addSolveInsights(r, [session("mc", { moveCountOnly: true })])).toBeNull();
    expect(getFacts(r.id)).toBeUndefined();
  });

  it("primeInsights backfills eligible solves on the current stage detection, not stale ones nor move-count-only sessions", async () => {
    const a = { ...solves.s1, sessionId: "a" };
    const stale = { ...solves.s4, id: "stale", sessionId: "a", stagesVersion: 0 };
    const mc = { ...solves.s13, id: "mc-solve", sessionId: "mc" };
    primeInsights([a, stale, mc], [session("a"), session("mc", { moveCountOnly: true })]);
    for (let i = 0; i < 20 && !getFacts(a.id); i++) await wait();
    expect(getFacts(a.id)).toBeDefined();
    expect(getFacts("stale")).toBeUndefined();
    expect(getFacts("mc-solve")).toBeUndefined();
  });

  it("the all-time best: a solve without cube moves does not count, one on an older stage detection does (A7)", () => {
    const a = { ...solves.s1, sessionId: "a", startMethod: "spacebar" as const };
    const pop = populationOf(a, a.cfop!);
    const before = a.endedAt + 1;
    // a spacebar solve with no cube moves: cfop [] — the same population key as `a`
    const noMoves = { ...a, id: "no-moves", moves: [], cfop: [], timeMs: 1000, endedAt: a.endedAt - 10 };
    // on an older stage detection: counted, on its recomputed boundaries
    const stale = { ...a, id: "stale", cfop: [], stagesVersion: 0, timeMs: 2000, endedAt: a.endedAt - 20 };
    expect(populationOf(noMoves, noMoves.cfop)).toBe(pop);
    primeInsights([a, noMoves, stale], [session("a")]);
    expect(recordBestMs(pop, before)).toBe(2000);
  });

  it("pruning: a solve that is gone leaves the cache on the next prime", () => {
    const r = { ...solves.s13, sessionId: "a" };
    addSolveInsights(r, [session("a")]);
    expect(getFacts(r.id)).toBeDefined();
    primeInsights([], [session("a")]);
    expect(getFacts(r.id)).toBeUndefined();
  });
});
