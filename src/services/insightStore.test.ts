import "../testSetup";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { MAX_CHARS, algsFingerprint, attachPairs, clearFacts, clearStoredFacts, flushFacts, getFacts, pruneFacts, putFacts, reloadFacts, revalidateFacts } from "./insightStore";
import { loadAlgGroup, saveAlgGroupStructural } from "./algorithmStore";
import { INSIGHTS_VERSION, type SolveFacts } from "../logic/insights/types";
import { STAGES_VERSION } from "../logic/stageDetection/lastLayerShared";

const KEY = "nact_solve_insights";
const facts = (id: string, endedAt = 1): SolveFacts => ({
  v: INSIGHTS_VERSION,
  id,
  endedAt,
  timeMs: 10000,
  population: "CFOP|0|cube",
  isDNF: false,
  units: [],
  budget: { turningMs: 10000, mistakesMs: 0, idle: { other: 0, cross_pause: 0, f2l_between: 0, f2l_inside: 0, oll_recog: 0, pll_recog: 0, auf: 0, ll_inside: 0, step_look: 0, step_inside: 0 } },
  mistakes: [],
});

describe("insightStore", () => {
  beforeEach(() => {
    localStorage.clear();
    reloadFacts();
  });
  afterEach(() => clearFacts());

  it("round trip through storage", () => {
    putFacts(facts("a"));
    expect(getFacts("a")?.id).toBe("a");
    flushFacts();
    reloadFacts();
    expect(getFacts("a")).toEqual(facts("a"));
  });

  it("a stored version or stage version that differs drops everything", () => {
    localStorage.setItem(KEY, JSON.stringify({ v: INSIGHTS_VERSION + 1, stages: STAGES_VERSION, algs: algsFingerprint(), facts: { a: facts("a") } }));
    reloadFacts();
    expect(getFacts("a")).toBeUndefined();
    expect(localStorage.getItem(KEY)).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ v: INSIGHTS_VERSION, stages: STAGES_VERSION - 1, algs: algsFingerprint(), facts: { a: facts("a") } }));
    reloadFacts();
    expect(getFacts("a")).toBeUndefined();
  });

  it("pair efficiency is kept with cached facts (and survives a reload); a malformed one is dropped", () => {
    const pairs = { key: "p1|a|U|0:5", list: [{ unit: "f2l-1" as const, slot: "FR", caseId: "F2L 7", movesUsed: 11, optimal: 6, optimalAlg: "R U R'", stdAlgMoves: 7, stdAlg: "U R U' R'", excess: 4, flag: true }] };
    attachPairs("a", pairs); // not cached: nothing to attach to
    expect(getFacts("a")).toBeUndefined();
    putFacts(facts("a"));
    attachPairs("a", pairs);
    flushFacts();
    reloadFacts();
    expect(getFacts("a")?.pairs).toEqual(pairs);
    localStorage.setItem(KEY, JSON.stringify({ v: INSIGHTS_VERSION, stages: STAGES_VERSION, algs: algsFingerprint(), facts: { b: { ...facts("b"), pairs: { key: 3 } } } }));
    reloadFacts();
    expect(getFacts("b")).toBeDefined();
    expect(getFacts("b")?.pairs).toBeUndefined();
  });

  it("pruneFacts removes the solves that are gone", () => {
    putFacts(facts("a"));
    putFacts(facts("b"));
    pruneFacts(new Set(["b"]));
    expect(getFacts("a")).toBeUndefined();
    expect(getFacts("b")).toBeDefined();
  });

  it("is capped by size: the newest solves whose JSON fits in MAX_CHARS are written; memory keeps them all", () => {
    const one = JSON.stringify(facts("s000", 0)).length;
    const n = Math.ceil(MAX_CHARS / one) + 50;
    for (let i = 0; i < n; i++) putFacts(facts(`s${String(i).padStart(3, "0")}`, i));
    flushFacts();
    const raw = localStorage.getItem(KEY)!;
    expect(raw.length).toBeLessThanOrEqual(MAX_CHARS);
    const ids = Object.keys(JSON.parse(raw).facts);
    expect(ids.length).toBeGreaterThan(n - 120);
    expect(ids).toContain(`s${n - 1}`);
    expect(ids).not.toContain("s000");
    expect(getFacts("s000")).toBeDefined(); // memory: the cap is for storage only (code review S2)
  });

  it("an entry with the wrong shape is dropped on load (N9)", () => {
    localStorage.setItem(KEY, JSON.stringify({ v: INSIGHTS_VERSION, stages: STAGES_VERSION, algs: algsFingerprint(), facts: { a: facts("a"), b: { v: INSIGHTS_VERSION, id: "b" } } }));
    reloadFacts();
    expect(getFacts("a")).toBeDefined();
    expect(getFacts("b")).toBeUndefined();
  });

  it("a change to the algorithm sets drops the cache (S3)", () => {
    putFacts(facts("a"));
    flushFacts();
    expect(revalidateFacts()).toBe(false);
    const pll = loadAlgGroup("pll");
    saveAlgGroupStructural("pll", pll.map((c, i) => (i === 0 ? { ...c, algList: [...c.algList, { ...c.algList[0], id: "test-extra", alg: "R U R' U'" }] } : c)));
    expect(revalidateFacts()).toBe(true);
    expect(getFacts("a")).toBeUndefined();
  });

  it("clearStoredFacts (the solve history needs the room) removes the key and stops writing; memory stays", () => {
    putFacts(facts("a"));
    flushFacts();
    clearStoredFacts();
    expect(localStorage.getItem(KEY)).toBeNull();
    putFacts(facts("b"));
    flushFacts();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(getFacts("a")).toBeDefined();
  });

  it("a setItem that throws leaves memory usable and does not throw", () => {
    const original = localStorage.setItem;
    localStorage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    try {
      putFacts(facts("a"));
      expect(() => flushFacts()).not.toThrow();
      expect(getFacts("a")?.id).toBe("a");
    } finally {
      localStorage.setItem = original;
    }
  });

  it("on a quota error the newer half is kept", () => {
    const original = localStorage.setItem.bind(localStorage);
    let calls = 0;
    localStorage.setItem = (k: string, v: string) => {
      if (++calls === 1) throw new Error("QuotaExceededError");
      original(k, v);
    };
    try {
      for (let i = 0; i < 10; i++) putFacts(facts(`s${i}`, i));
      flushFacts();
    } finally {
      localStorage.setItem = original;
    }
    expect(Object.keys(JSON.parse(localStorage.getItem(KEY)!).facts).length).toBeGreaterThan(2);
    expect(Object.keys(JSON.parse(localStorage.getItem(KEY)!).facts)).toContain("s9");
    expect(Object.keys(JSON.parse(localStorage.getItem(KEY)!).facts)).not.toContain("s0");
  });

  it("after two failed writes storage is left alone (N9)", () => {
    const original = localStorage.setItem.bind(localStorage);
    let calls = 0;
    localStorage.setItem = (k: string, v: string) => {
      calls++;
      throw new Error("QuotaExceededError");
    };
    try {
      putFacts(facts("a"));
      flushFacts();
      expect(calls).toBe(2);
      flushFacts();
      expect(calls).toBe(2);
    } finally {
      localStorage.setItem = original;
    }
  });
});
