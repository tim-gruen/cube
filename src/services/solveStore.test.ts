import { describe, it, expect, beforeEach } from "bun:test";
import "../testSetup";
import { getSolves, saveSolve, deleteSolve, patchSolve, getSolvesForSession, ensureDefaultSession, getSessions } from "./solveStore";
import { recordDb } from "./db";
import type { SolveRecord } from "../types/solve";

function makeSolve(overrides: Partial<SolveRecord> = {}): SolveRecord {
  return {
    id: crypto.randomUUID(),
    sessionId: "s1",
    method: "CFOP",
    startMethod: "cube-move",
    stopMethod: "cube-solved",
    timerStartedAt: 0,
    firstMoveAt: 10,
    timeToFirstMoveMs: 10,
    endedAt: 1000,
    timeMs: 1000,
    scramble: "R U R' U'",
    scrambleMoves: ["R", "U", "R'", "U'"],
    moves: [],
    reducedMoves: [],
    moveCount: 0,
    tps: 0,
    cfop: [],
    roux: [],
    lbl: [],
    isDNF: false,
    ...overrides,
  };
}

describe("solveStore", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("saves and retrieves solves", () => {
    const solve = makeSolve();
    saveSolve(solve);
    expect(getSolves()).toHaveLength(1);
    expect(getSolves()[0].id).toBe(solve.id);
  });

  it("filters solves by session", () => {
    saveSolve(makeSolve({ sessionId: "a" }));
    saveSolve(makeSolve({ sessionId: "b" }));
    expect(getSolvesForSession("a")).toHaveLength(1);
    expect(getSolvesForSession("b")).toHaveLength(1);
  });

  it("patchSolve merges fields into an existing solve — the self-heal path for legacy records missing newer boundary lists", () => {
    const solve = makeSolve();
    saveSolve(solve);
    // Simulate a record written before `lbl` existed.
    const stored = JSON.parse(localStorage.getItem("nact_solves")!);
    delete stored[0].lbl;
    localStorage.setItem("nact_solves", JSON.stringify(stored));

    patchSolve(solve.id, { lbl: [{ stage: "cross", moveIndex: 3, timestampMs: 100 }] });
    const healed = getSolves()[0];
    expect(healed.lbl).toHaveLength(1);
    expect(healed.timeMs).toBe(solve.timeMs); // untouched fields preserved
  });

  it("a full localStorage drops no old solve: the new one stays in memory, is reported, and stored with the next save", () => {
    for (let i = 0; i < 5; i++) saveSolve(makeSolve({ id: `old-${i}` }));
    const realSetItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (key: string, value: string) => {
      if (key === "nact_solves" && JSON.parse(value).length > 5) throw new DOMException("quota exceeded", "QuotaExceededError");
      realSetItem(key, value);
    };
    try {
      expect(() => saveSolve(makeSolve({ id: "new" }))).not.toThrow();
    } finally {
      localStorage.setItem = realSetItem;
    }
    expect(JSON.parse(localStorage.getItem("nact_solves")!)).toHaveLength(5);
    expect(getSolves().map((s) => s.id)).toEqual(["old-0", "old-1", "old-2", "old-3", "old-4", "new"]);
    expect(recordDb.problem()?.kind).toBe("write");

    saveSolve(makeSolve({ id: "newer" }));
    expect(recordDb.problem()).toBeNull();
    expect(JSON.parse(localStorage.getItem("nact_solves")!).map((s: SolveRecord) => s.id)).toEqual(["old-0", "old-1", "old-2", "old-3", "old-4", "new", "newer"]);
  });

  it("saveSolve clears the insight cache when the quota is hit (code review M1)", () => {
    for (let i = 0; i < 5; i++) saveSolve(makeSolve({ id: `old-${i}` }));
    localStorage.setItem("nact_solve_insights", "x".repeat(1000));
    const realSetItem = localStorage.setItem.bind(localStorage);
    // the quota: the solves fit only once the insight cache is gone
    localStorage.setItem = (key: string, value: string) => {
      if (key === "nact_solves" && localStorage.getItem("nact_solve_insights") !== null) throw new DOMException("quota exceeded", "QuotaExceededError");
      realSetItem(key, value);
    };
    try {
      expect(() => saveSolve(makeSolve({ id: "new" }))).not.toThrow();
    } finally {
      localStorage.setItem = realSetItem;
    }
    expect(localStorage.getItem("nact_solve_insights")).toBeNull();
    expect(getSolves().map((s) => s.id)).toEqual(["old-0", "old-1", "old-2", "old-3", "old-4", "new"]);
  });

  it("persists solves in a compact on-disk shape and reconstructs the full SolveRecord on read", () => {
    const solve = makeSolve({
      timerStartedAt: 5000,
      scramble: "R U R' U' F2",
      scrambleMoves: ["R", "U", "R'", "U'", "F2"],
      moves: [
        { move: "R", timestamp: 5100, relativeMs: 100, phase: "active" },
        { move: "R", timestamp: 5250, relativeMs: 250, phase: "active" }, // collapses with the previous R -> R2
        { move: "U'", timestamp: 5400, relativeMs: 400, phase: "active" },
      ],
      reducedMoves: ["R2", "U'"],
    });
    saveSolve(solve);

    // What's ACTUALLY on disk drops the redundant fields entirely.
    const raw = JSON.parse(localStorage.getItem("nact_solves")!);
    expect(raw[0].reducedMoves).toBeUndefined();
    expect(raw[0].scrambleMoves).toBeUndefined();
    expect(raw[0].moves[0]).toEqual({ move: "R", relativeMs: 100 });

    // getSolves() reconstructs everything exactly.
    const [reloaded] = getSolves();
    expect(reloaded.scrambleMoves).toEqual(["R", "U", "R'", "U'", "F2"]);
    expect(reloaded.reducedMoves).toEqual(["R2", "U'"]);
    expect(reloaded.moves).toEqual([
      { move: "R", relativeMs: 100, timestamp: 5100, phase: "active" },
      { move: "R", relativeMs: 250, timestamp: 5250, phase: "active" },
      { move: "U'", relativeMs: 400, timestamp: 5400, phase: "active" },
    ]);
  });

  it("reads solves saved by an older build (full shape on disk); the next write stores them compact", () => {
    const legacy = makeSolve({ timerStartedAt: 0, moves: [{ move: "R", timestamp: 100, relativeMs: 100, phase: "active" }] });
    localStorage.setItem("nact_solves", JSON.stringify([legacy]));

    const [hydrated] = getSolves();
    expect(hydrated.reducedMoves).toEqual(["R"]);
    expect(hydrated.moves).toEqual([{ move: "R", relativeMs: 100, timestamp: 100, phase: "active" }]);

    patchSolve(legacy.id, { isDNF: true });
    const raw = JSON.parse(localStorage.getItem("nact_solves")!);
    expect(raw[0].reducedMoves).toBeUndefined();
    expect(raw[0].moves[0]).toEqual({ move: "R", relativeMs: 100 });
  });

  it("callers get their own list, and can't change the records kept in memory", () => {
    saveSolve(makeSolve({ id: "a", moves: [{ move: "R", timestamp: 100, relativeMs: 100, phase: "active" }] }));
    getSolves().length = 0;
    const [a] = getSolves();
    expect(() => (a.timeMs = 1)).toThrow();
    expect(() => (a.moves[0].move = "U")).toThrow();
    expect(getSolves()[0]).toBe(a); // not read again
  });

  it("deletes a solve by id", () => {
    const solve = makeSolve();
    saveSolve(solve);
    deleteSolve(solve.id);
    expect(getSolves()).toHaveLength(0);
  });

  it("ensureDefaultSession creates one session and reuses it", () => {
    const id1 = ensureDefaultSession();
    const id2 = ensureDefaultSession();
    expect(id1).toBe(id2);
    expect(getSessions()).toHaveLength(1);
  });

  it("getSessions backfills inputMethod/startingStage/solveMethod on sessions written by an older build", () => {
    // Simulates a session saved before StoredSession grew these fields —
    // written directly to bypass saveSession's current (already-typed) shape.
    localStorage.setItem(
      "nact_sessions",
      JSON.stringify([{ id: "legacy-1", name: "Main", inspectionMode: "wca" }])
    );

    const sessions = getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].inputMethod).toBe("cube");
    expect(sessions[0].startingStage).toBe("scratch"); // must default to scratch, not stay undefined — see normalizeSession's doc comment
    expect(sessions[0].solveMethod).toBe("CFOP"); // same reasoning — must default, not stay undefined
    expect(sessions[0].customInspectionSeconds).toBe(15); // and the custom-inspection default

    // Self-healed: a second read (or a raw localStorage export) sees the
    // backfilled fields too, not just the in-memory return value.
    const raw = JSON.parse(localStorage.getItem("nact_sessions")!);
    expect(raw[0].startingStage).toBe("scratch");
    expect(raw[0].solveMethod).toBe("CFOP");
  });
});
