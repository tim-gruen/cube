import { describe, expect, test } from "bun:test";
import { mergeBackup as merge, newAttempts } from "./backupMerge";

const T = 1_796_000_000_000;
/** A minimal valid stored solve. */
const sv = <X extends object>(x: X) => ({ moves: [], scramble: "R U", timeMs: 1000, ...x });
const mergeBackup: typeof merge = (current, backup) =>
  merge(current, { ...backup, solves: Array.isArray(backup.solves) ? backup.solves.map((s) => (s && typeof s === "object" && "id" in s && !("bad" in s) ? sv(s) : s)) : backup.solves });

describe("mergeBackup", () => {
  test("adds new solves into the same-named session, keeps existing ones, time order", () => {
    const current = {
      solves: [
        { id: "a", sessionId: "main-here", endedAt: T + 10, v: "here" },
        { id: "b", sessionId: "main-here", endedAt: T + 30, v: "here" },
      ],
      sessions: [{ id: "main-here", name: "Main" }],
    };
    const backup = {
      solves: [
        { id: "b", sessionId: "main-there", endedAt: T + 30, v: "there" },
        { id: "c", sessionId: "main-there", endedAt: T + 20, v: "there" },
        { id: "d", sessionId: "other", endedAt: T + 40, v: "there" },
      ],
      sessions: [
        { id: "main-there", name: "Main" },
        { id: "other", name: "OH" },
      ],
    };
    const r = mergeBackup(current, backup);
    expect(r.solves.map((s) => s.id)).toEqual(["a", "c", "b", "d"]);
    expect(r.solves.find((s) => s.id === "b")?.v).toBe("here");
    expect(r.solves.find((s) => s.id === "c")?.sessionId).toBe("main-here");
    expect(r.solves.find((s) => s.id === "d")?.sessionId).toBe("other");
    expect(r.sessions.map((s) => s.id)).toEqual(["main-here", "other"]);
    expect([r.added, r.skipped, r.sessionsAdded]).toEqual([2, 1, 1]);
  });

  test("undated solves stay first, a malformed backup adds nothing", () => {
    const current = { solves: [{ id: "x", sessionId: "s", endedAt: 5 }, { id: "y", sessionId: "s", endedAt: T }], sessions: [{ id: "s", name: "Main" }] };
    expect(mergeBackup(current, { solves: undefined, sessions: "nope" }).solves.map((s) => s.id)).toEqual(["x", "y"]);
    const r = mergeBackup(current, { solves: [{ id: "z", sessionId: "s", endedAt: T - 1 }, null, { nope: 1 }], sessions: [] });
    expect(r.solves.map((s) => s.id)).toEqual(["x", "z", "y"]);
    expect(r.added).toBe(1);
    expect(r.invalid).toBe(2);
  });

  test("a record that would not load (no moves / scramble) is skipped as invalid", () => {
    const r = merge({ solves: [] as { id: string }[], sessions: [] as { id: string; name: string }[] }, { solves: [sv({ id: "ok", endedAt: T }), { id: "bad1", scramble: "R", timeMs: 1 }, { id: "bad2", moves: [], timeMs: 1 }], sessions: [] });
    expect(r.solves.map((s) => s.id)).toEqual(["ok"]);
    expect(r.invalid).toBe(2);
  });
});

test("the last-layer exercises are in a backup whole, and added once", () => {
  const a = { id: "f", type: "ll-flow", timeMs: 900, moves: [], flow: { pairTurns: 3, ollTurns: 9, oll: "OLL 27", edges: "none", waitMs: 700 } };
  const b = { id: "s", type: "ll-see", timeMs: 900, moves: [], did: "OLL 26", twoSteps: true, recognitionMs: 800 };
  const read = JSON.parse(JSON.stringify([a, b]));
  expect(newAttempts([], read)).toEqual([a, b] as never);
  expect(newAttempts([{ id: "f" }], read)).toEqual([b] as never);
});

test("a lookahead try keeps its step and what it asked for, one from before there were steps stays as it is", () => {
  const base = { type: "lookahead", endedAt: T, scramble: "R U", timeMs: 9000, moves: [] };
  const steps = [{ ...base, id: "a", step: "find", passed: false, missedFor: "asked", askedAt: [6], hintUsed: true }, { ...base, id: "b", step: "find", passed: true, shown: [{ at: 0, slot: "FR", ms: -400 }], hadNext: { had: 2, n: 3 } }, { ...base, id: "c", pace: 120, passed: true }];
  expect(newAttempts<{ id: string }>([], JSON.parse(JSON.stringify(steps)))).toEqual(steps);
  expect(newAttempts([{ id: "a" }], steps).map((a) => a.id)).toEqual(["b", "c"]);
});
