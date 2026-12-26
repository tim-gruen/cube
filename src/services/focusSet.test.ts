import "../testSetup";
import { beforeEach, describe, expect, it } from "bun:test";
import type { SolveFacts } from "../logic/insights/types";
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
    const s = start({ goal: "f2l_flow", solves: 2, mark: 900, level: 12, source: "coach" })!;
    expect(current()).toBe(s);
    recordFocusSolve(solve("a", 500));
    expect(told).toBe(2);
    off();
    reload();
    expect(current()).toMatchObject({ id: s.id, source: "coach", results: [{ solveId: "a", pass: true }] });
    expect(current()).toBe(current()); // a stable snapshot
  });

  it("ends by itself, keeps the next mark, and gives way to the next solve", () => {
    start({ goal: "f2l_flow", solves: 1, mark: 900, level: 12 });
    recordFocusSolve(solve("a", 780));
    expect(current()!.endedAt).not.toBeNull();
    expect(keptMark("f2l_flow")).toBe(800);
    recordFocusSolve(solve("b", 500));
    expect(current()).toBeNull();
    expect(start({ goal: "f2l_flow", level: 12 })!.rules[0].max).toBe(800);
    expect(start({ goal: "f2l_flow", level: 12, mark: 700 })!.rules[0].max).toBe(700);
  });

  it("forgets a deleted solve; stop ends it", () => {
    start({ goal: "f2l_flow", solves: 2, mark: 900, level: 12 });
    recordFocusSolve(solve("a", 500));
    forgetFocusSolve("a");
    expect(current()!.results).toEqual([]);
    stop();
    expect(current()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("an unknown goal and a broken store are no set", () => {
    expect(start({ goal: "nope", level: 12 })).toBeNull();
    localStorage.setItem(KEY, "{broken");
    reload();
    expect(current()).toBeNull();
  });
});
