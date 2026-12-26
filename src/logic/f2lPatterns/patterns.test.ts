/** Many seeds were measured by hand (20 each, see the numbers below); here a few, so that the suite stays quick. */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { unreframe, view } from "@wodzik/cubecore/core";
import { type F2lOptions, syntheticF2ls } from "../../testing/syntheticF2l";
import { frameForBottom } from "../trainerCatalog";
import { rng } from "../../testing/syntheticHistory";
import { type Focus, f2lFor, fits } from "./focus";
import { type WeaknessKey, howTo } from "./howTo";
import { type Report, type Statement, patterns, setResult } from "./patterns";
import { type F2lRow, exampleOf, rawOfAttempt, rowOf } from "./rows";
import { setText, silence, statementText } from "./words";
import { solves } from "./good";

// hundreds of F2Ls are made up and read
setDefaultTimeout(180_000);

const rows = (o: F2lOptions): F2lRow[] => syntheticF2ls(o).flatMap((m) => rowOf(rawOfAttempt(m.attempt)!) ?? []);
const names = (r: Report) => r.statements.map((s) => statementText(s).key);

// Found in 20 histories each at 30 / 60 / 120 tries: slot 13 / 20 / 20, last pair 15 / 19 / 20, hidden pieces 9 / 17 / 19,
// after a long pair 8 / 12 / 20, beat 18 / 20 / 20, cases 8 / 18 / 20, filler 20 / 20 / 20. Nothing planted: 6 false in 480 looks.
describe("planted weaknesses", () => {
  test.each([
    ["a slot", { plants: { slots: { BL: 0.4 } } }, "f2l-slot"],
    ["the last pair", { plants: { order: { 4: 0.4 } } }, "f2l-order"],
    ["a beat", { pace: (n: number) => 100 + 10 * (n % 5), plants: { abovePace: { pace: 120, more: 0.4 } } }, "f2l-pace"],
    ["turns for nothing", { miss: 0.5, lostWay: { "to-and-fro": 1, undone: 1 } }, "f2l-filler"],
  ] as [string, F2lOptions, WeaknessKey][])("%s", (_n, o, key) => {
    expect(names(patterns(rows({ tries: 80, seed: 15, ...o })))).toContain(key);
  });
  test("a case done the long way is listed, with an own try that a shorter way solves as well", () => {
    const made = syntheticF2ls({ tries: 120, seed: 8, plants: { longCases: ["F2L 1", "F2L 4"] } });
    const r = patterns(made.flatMap((m) => rowOf(rawOfAttempt(m.attempt)!) ?? []));
    const w = r.weak.find((x) => ["F2L 1", "F2L 4"].includes(x.caseId))!;
    const ex = exampleOf(rawOfAttempt(made.find((m) => m.attempt.id === w.example.id)!.attempt)!, w.example.slot)!;
    expect(ex.own.length).toBeGreaterThan(ex.better.length);
    expect(solves(ex.setup, ex.slot!, ex.better)).toBe(true);
    expect(solves(ex.setup, ex.slot!, ex.own)).toBe(true);
  });
  test("trained away: no longer said", () => {
    const old = rows({ tries: 60, seed: 3, endAt: Date.UTC(2026, 10, 1), plants: { slots: { BL: 0.4 } } });
    const now = rows({ tries: 60, seed: 6, miss: 0.2 }).map((r) => ({ ...r, id: `n${r.id}` }));
    expect(names(patterns(old))).toContain("f2l-slot");
    expect(names(patterns([...old, ...now]))).not.toContain("f2l-slot");
  });
});

describe("nothing planted", () => {
  test("silent, and says so", () => {
    for (const o of [{ seed: 8 }, { seed: 15, rotate: 0.3 }, { seed: 22, pace: (n: number) => 100 + 10 * (n % 5) }]) {
      const r = patterns(rows({ tries: 60, ...o }));
      expect(r.statements.map((s) => statementText(s).title)).toEqual([]);
      expect(silence(r)).toContain("No pattern");
    }
  });
  test("few tries: counts and how many are missing, no claim", () => {
    const r = patterns(rows({ tries: 6, miss: 0.9 }));
    expect([r.enough, r.more, r.statements.length, r.weak.length]).toEqual([false, 4, 0, 0]);
    expect(r.slots.drill.reduce((a, s) => a + s.n, 0)).toBe(18);
    expect(patterns([]).more).toBe(10);
  });
});

describe("a set against its goal", () => {
  const set = rows({ tries: 10, seed: 2, miss: 0 });
  test("counts the pairs it was for", () => {
    const goal = { key: "f2l-slot", habit: { kind: "slot", slot: "BL" } } as const;
    const r = setResult(goal, set, 10);
    expect(r.n).toBeGreaterThan(3);
    expect(r.done).toBe(true);
    expect(setText(goal, r)).toBe(`Back left pair: ${r.n} of ${r.n} in time. That is the goal.`);
    expect(setText({ key: "f2l-pace" }, setResult({ key: "f2l-pace" }, set, 5))).toBe("5 of 10 passed. The goal is 7 of 10.");
    expect(setResult({ key: "f2l-filler" }, set, 10)).toEqual({ good: 10, n: 10, done: true });
  });
});

describe("F2Ls for a pattern", () => {
  test.each([[{ kind: "slot", slot: "BL" }], [{ kind: "back" }], [{ kind: "hidden" }], [{ kind: "stuck" }]] as [Focus][])("%o", (focus) => {
    const r = rng(7);
    const run = f2lFor(focus, r.next);
    let x = run.next();
    while (!x.done) x = run.next();
    expect(fits(x.value, focus)).toBeGreaterThanOrEqual(0.5);
    const frame = frameForBottom("U");
    // and still does on the cube, white down
    expect(fits(view(unreframe(x.value, frame), frame), focus)).toBe(fits(x.value, focus));
  });
});

describe("how to do it", () => {
  test("every key: one to three steps, what to practise, when it is done", () => {
    const keys: WeaknessKey[] = ["f2l-slot", "f2l-back", "f2l-hidden", "f2l-stuck", "f2l-order", "f2l-after-long", "f2l-after-back", "f2l-after-rotation", "f2l-pace", "f2l-filler", "f2l-wrong", "f2l-case", "f2l-stuck-turns"];
    for (const k of keys)
      for (const c of [{ slot: "BL", order: 1, holds: 110, breaks: 120 }, { slot: "FR", order: 4, holds: 110, breaks: 120 }] as const) {
        const h = howTo(k, c);
        expect(h.steps.length).toBeGreaterThan(0);
        expect(h.steps.length).toBeLessThanOrEqual(3);
        expect(h.practice).toContain("10");
        expect(h.done).toStartWith("Done when");
        expect(JSON.stringify(h)).not.toContain("undefined");
      }
  });
  test("a statement starts exactly the practice it names", () => {
    const s: Statement = { type: "pace", pace: { holds: 110, breaks: 120, below: { n: 30, broke: 3 }, above: { n: 30, broke: 20 }, p: 0, cost: 1 } };
    expect(statementText(s).practice).toEqual({ type: "drill", focus: null, pace: 110, goal: { key: "f2l-pace", holds: 110 } });
  });
});
