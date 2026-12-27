import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { getAttackSessions, saveAttackSession } from "./attackStore";
import { ensureDefaultSession } from "./solveStore";
import { keep } from "./keep";

const kept = new Map<string, string>();
let room = true;
const before = (globalThis as Record<string, unknown>).localStorage;
beforeEach(() => {
  kept.clear();
  room = true;
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => kept.get(k) ?? null,
    removeItem: (k: string) => void kept.delete(k),
    setItem: (k: string, v: string) => {
      if (!room) throw new DOMException("full", "QuotaExceededError");
      kept.set(k, v);
    },
  };
  spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  (globalThis as Record<string, unknown>).localStorage = before;
  mock.restore();
});

describe("a browser with no room left", () => {
  it("says so and goes on", () => {
    expect(keep("a", "1")).toBe(true);
    room = false;
    expect(keep("a", "2")).toBe(false);
    expect(localStorage.getItem("a")).toBe("1");
  });

  it("a time attack still comes to its end, and there is a session to solve in", () => {
    room = false;
    expect(() => saveAttackSession({ group: "pll" } as never)).not.toThrow();
    expect(getAttackSessions("pll")).toEqual([]);
    expect(() => ensureDefaultSession()).not.toThrow();
  });
});
