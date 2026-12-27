import { describe, expect, test } from "bun:test";
import { checks, decodeState, view } from "@wodzik/cubecore/core";
import { type Solver, madeUpCheckup } from "../../testing/checkupSolver";
import { rng } from "../../testing/syntheticHistory";
import { casesOf, meanLength } from "../coach/cases";
import { frameForBottom } from "../trainerCatalog";
import { measure } from "./measure";
import { CROSSES, PER_KIND, REPS, SETS, TURNS_OFF, USUAL_TURNS, drawF2l, drawLastLayer, f2lTurns, minutesLeft, nextOf, resumed } from "./tasks";
import type { Limit, Run } from "./types";
import { checkupOf, comparedWith, limitOf } from "./verdict";
import { because, changeText, headline, reason } from "./words";

const solver = (hands: number, plan: number, pairs: number, last: number, more: Partial<Solver> = {}): Solver => ({ over: { hands, plan, pairs, last }, ...more });
const RUNS = 300;
/** Share of the check-ups that name each limit. */
function named(s: Solver): (l: Limit) => number {
  const n = new Map<Limit, number>();
  for (let i = 0; i < RUNS; i++) {
    const { run, rows } = madeUpCheckup(s, i + 1);
    const l = limitOf(measure(run.trials, rows, 12));
    n.set(l, (n.get(l) ?? 0) + 1);
  }
  return (l) => (n.get(l) ?? 0) / RUNS;
}
const made = (s: Solver, seed: number, at = seed) => {
  const { run, rows } = madeUpCheckup(s, seed);
  return checkupOf({ ...run, id: String(at) }, rows, 12, at);
};

describe("which limit is named", () => {
  test.each([
    ["hands", solver(3000, 150, 300, 150)],
    ["pairs", solver(300, 150, 2500, 150)],
    ["plan", solver(300, 2000, 300, 150)],
    ["last", solver(300, 150, 300, 2000)],
  ] as [Limit, Solver][])("%s: in most check-ups, a wrong one almost never", (limit, s) => {
    const share = named(s);
    expect(share(limit)).toBeGreaterThan(0.85);
    expect(share(limit) + share(null) + (limit === "hands" ? 0 : share("eyes"))).toBeGreaterThan(0.99);
  });
  test("hands and eyes about the same: not clear yet", () => expect(named(solver(1500, 500, 500, 500))(null)).toBeGreaterThan(0.8));
  test("at the goal: none", () => expect(named(solver(-400, -100, -200, -100))("none")).toBeGreaterThan(0.85));
});

describe("the attempts", () => {
  const frame = frameForBottom("U");
  const ll = drawLastLayer(frame, new Set(), rng(1).next);
  const run: Run = { id: "a", startedAt: 0, bottom: "U", f2l: [], ll, trials: [] };

  test("in order, each once, then none", () => {
    const seen: string[] = [];
    const r: Run = { ...run, trials: [] };
    for (let n = nextOf(r); n; n = nextOf(r)) {
      seen.push(n.task === "f2l" ? `f2l ${n.set}` : n.task);
      const at = seen.length;
      r.trials.push(n.task === "cross" ? { task: "cross", at, ms: 1, turns: 6, stopMs: 0 } : n.task === "f2l" ? { task: "f2l", at, set: n.set, ms: 1, turns: 28 } : { task: "ll", at, case: n.case, again: n.again, ok: true, lookMs: 1, ms: 1 });
    }
    expect(seen.length).toBe(CROSSES + SETS * REPS + PER_KIND * 4);
    expect(seen.slice(0, CROSSES)).toEqual(Array(CROSSES).fill("cross"));
    expect(seen.slice(CROSSES, CROSSES + REPS)).toEqual(Array(REPS).fill("f2l 0"));
    expect(minutesLeft(null)).toBeGreaterThan(minutesLeft({ ...r, trials: r.trials.slice(0, 20) }));
  });

  test("after a break an F2L half known is begun again, what is done stays", () => {
    const cross = Array.from({ length: CROSSES }, (_, i) => ({ task: "cross" as const, at: i, ms: 1, turns: 6, stopMs: 0 }));
    const f2l = Array.from({ length: REPS + 2 }, (_, i) => ({ task: "f2l" as const, at: 10 + i, set: Math.floor(i / REPS), ms: 1, turns: 28 }));
    const half = { ...run, trials: [...cross, ...f2l] };
    expect(resumed(half, 60_000).trials.length).toBe(CROSSES + REPS + 2);
    expect(nextOf(resumed(half, 3_600_000))).toEqual({ task: "f2l", set: 1, rep: 0 });
    expect(resumed({ ...run, trials: cross }, 3_600_000).trials.length).toBe(CROSSES);
  });

  test("F2Ls are equally long: cross in, no pair in, the usual number of turns", () => {
    const r = rng(7);
    for (let i = 0; i < 4; i++) {
      const v = view(drawF2l(frame, r.next), frame);
      expect(checks.crossSolved(v)).toBe(true);
      expect(checks.solvedPairs(v)).toEqual([]);
      expect(Math.abs(f2lTurns(v)! - USUAL_TURNS)).toBeLessThanOrEqual(TURNS_OFF);
    }
  }, 20_000);

  test("last-layer cases: usual length, none twice, none of the check-up before", () => {
    expect(ll.map((c) => c.kind)).toEqual([...Array(PER_KIND).fill("oll"), ...Array(PER_KIND).fill("pll")]);
    const seen = new Set(ll.map((c) => `${c.kind}:${c.name}`));
    expect(seen.size).toBe(PER_KIND * 2);
    const next = drawLastLayer(frame, seen, rng(2).next);
    expect(next.filter((c) => seen.has(`${c.kind}:${c.name}`))).toEqual([]);
    for (const c of [...ll, ...next]) {
      expect(checks.f2lSolved(view(decodeState(c.state)!, frame))).toBe(true);
      expect(Math.abs(casesOf(c.kind).find((x) => x.name === c.name)!.length - meanLength(c.kind))).toBeLessThanOrEqual(2);
    }
  });
});

describe("against the check-up before", () => {
  const share = (from: Solver, to: Solver, way: string | null) => {
    let n = 0;
    for (let i = 0; i < 200; i++) {
      const d = comparedWith(made(to, 1000 + i), made(from, i + 1));
      if (d.way === way) n++;
    }
    return n / 200;
  };
  const before = solver(300, 150, 2500, 150);
  test("nothing changed: said so, nearly always", () => expect(share(before, before, null)).toBeGreaterThan(0.85));
  test("1.8 s of finding pairs gone: seen", () => expect(share(before, solver(300, 150, 700, 150), "better")).toBeGreaterThan(0.9));
});

describe("the words", () => {
  test("a sentence with both numbers for every limit, and never an odd value", () => {
    for (const s of [solver(3000, 150, 300, 150), solver(300, 150, 2500, 150), solver(300, 2000, 300, 150), solver(300, 2000, 300, 150, { loses: 1 }), solver(300, 150, 300, 2000), solver(1500, 500, 500, 500), solver(300, 900, 900, 900), solver(-400, -100, -200, -100)])
      for (let i = 1; i < 12; i++) {
        const c = made(s, i);
        const text = [headline(c), because(c), reason(c) ?? "", changeText(comparedWith(c, made(s, i + 50)), "1 May")].join(" ");
        expect(text).not.toMatch(/NaN|undefined|null|[^b]-\d|Infinity/);
      }
  });
  test("pairs", () => {
    const c = Array.from({ length: 20 }, (_, i) => made(solver(300, 150, 2500, 150), i + 1)).find((x) => x.limit === "pairs")!;
    expect(because(c)).toMatch(/^Your hands can do an F2L in \d\.\d s\. In solves it takes \d\.\d s\. The rest is finding pieces\.$/);
    expect(c.how).toEqual({ id: "f2l-pauses" });
  });
});
