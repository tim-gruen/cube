import "../testSetup";
import { beforeEach, describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { longestStop } from "../logic/coach/progress";
import { type SolveFacts, TURN_ALLOWANCE_MS } from "../logic/insights/types";
import type { SolveRecord } from "../types/solve";
import { rowOfSolve } from "./coachData";
import { deleteSolve, saveSolve } from "./solveStore";
import { current, forgetFocusSolve, keptMark, recordFocusSolve, rereadFocusSet as reload, start, stop, subscribe } from "./focusSet";

const KEY = "nact_focus_set";
const unit = (id: string, gapMs: number) => ({ id, group: id.startsWith("f2l") ? "f2l" : id, reached: true, startMove: 0, endMove: 0, rawMoves: 8, moves: 8, totalMs: 1500, gapMs, lookMs: Math.max(0, gapMs - 300), pauseMs: 0, turnMs: 1200, mistakeMs: 0, aufMs: 0 });
const solve = (id: string, gap: number) => ({ id, endedAt: 1, timeMs: 14000, population: "p", isDNF: false, units: [unit("cross", 300), ...[1, 2, 3, 4].map((n) => unit(`f2l-${n}`, gap))], mistakes: [] }) as unknown as SolveFacts;

beforeEach(() => {
  localStorage.clear();
  reload();
});

describe("focusSet service", () => {
  it("starts, tells its listeners, and goes on after a reload", () => {
    let told = 0;
    const off = subscribe(() => told++);
    const s = start({ goal: "first_pair", solves: 2, mark: 900, level: 12, source: "coach" })!;
    expect(current()).toBe(s);
    recordFocusSolve(solve("a", 500));
    expect(told).toBe(2);
    off();
    reload();
    expect(current()).toMatchObject({ id: s.id, source: "coach", results: [{ solveId: "a", pass: true }] });
    expect(current()).toBe(current()); // a stable snapshot
  });

  it("ends by itself, keeps the next mark, and gives way to the next solve", () => {
    start({ goal: "first_pair", solves: 1, mark: 900, level: 12 });
    recordFocusSolve(solve("a", 780));
    expect(current()!.endedAt).not.toBeNull();
    expect(keptMark("first_pair")).toBe(800);
    recordFocusSolve(solve("b", 500));
    expect(current()).toBeNull();
    expect(start({ goal: "first_pair", level: 12 })!.rules[0].max).toBe(800);
    expect(start({ goal: "first_pair", level: 12, mark: 700 })!.rules[0].max).toBe(700);
  });

  it("forgets a deleted solve; stop ends it", () => {
    start({ goal: "first_pair", solves: 2, mark: 900, level: 12 });
    recordFocusSolve(solve("a", 500));
    forgetFocusSolve("a");
    expect(current()!.results).toEqual([]);
    stop();
    expect(current()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("the goal that only saw waits before a pair starts as the one that sees every stop, without its mark", () => {
    expect(start({ goal: "f2l_flow", mark: 900, level: 12 })).toMatchObject({ goal: "f2l_stops", rules: [{ measure: "f2l_stop", max: 900 }, { measure: "f2l_time" }] });
    expect(start({ goal: "f2l_flow", mark: 700, level: 12 })!.rules[0].max).toBe(900);
  });

  it("the longest stop comes from the solve as the coach reads it", () => {
    const fixtures = JSON.parse(readFileSync(join(import.meta.dir, "../logic/insights/__fixtures__/solves.json"), "utf8")) as Record<string, SolveRecord>;
    const record = { ...Object.values(fixtures).find((s) => s.method === "CFOP" && !s.isDNF)!, id: "stop-1", endedAt: Date.now(), excluded: undefined };
    saveSolve(record);
    try {
      start({ goal: "f2l_stops", solves: 1, mark: 100, level: 12 });
      recordFocusSolve({ ...solve("stop-1", 500) });
      expect(current()!.results[0]).toMatchObject({ pass: false, value: longestStop(rowOfSolve(record)!)!.ms + TURN_ALLOWANCE_MS });
    } finally {
      deleteSolve("stop-1");
    }
  });

  it("an unknown goal and a broken store are no set", () => {
    expect(start({ goal: "nope", level: 12 })).toBeNull();
    localStorage.setItem(KEY, "{broken");
    reload();
    expect(current()).toBeNull();
  });
});
