import { describe, expect, test } from "bun:test";
import { applyMoves, checks, decodeState, formatAlg, invert, parseAlg, view } from "@wodzik/cubecore/core";
import { type Solver, madeUpCheckup } from "../../testing/checkupSolver";
import { rng } from "../../testing/syntheticHistory";
import { casesOf, meanLength } from "../coach/cases";
import { frameForBottom } from "../trainerCatalog";
import { lastLayerMatters, lookSays, knownCross, measure } from "./measure";
import { CROSSES, PER_KIND, REPS, SETS, TURNS_OFF, USUAL_TURNS, drawF2l, drawLastLayer, f2lTurns, leftText, minutesLeft, nextOf, resumed } from "./tasks";
import type { Limit, Run, Trial } from "./types";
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
    // hands: held back while the F2Ls still get faster
    expect(share(limit)).toBeGreaterThan(limit === "hands" ? 0.75 : 0.85);
    expect(share(limit) + share(null) + (limit === "hands" ? 0 : share("eyes"))).toBeGreaterThan(0.99);
  });
  test("hands and eyes about the same: not clear yet", () => expect(named(solver(1500, 500, 500, 500))(null)).toBeGreaterThan(0.8));
  test("who learns an F2L slowly is not told it is the hands", () => {
    const slow = solver(1300, 300, 1300, 300, { forgets: 0.75 });
    expect(named(slow)("hands")).toBeLessThan(0.15);
    let without = 0;
    for (let i = 0; i < RUNS; i++) {
      const { run, rows } = madeUpCheckup(slow, i + 1);
      const m = measure(run.trials, rows, 12);
      m.facts.f2l.learningMs = 0;
      if (limitOf(m) === "hands") without++;
    }
    expect(without / RUNS).toBeGreaterThan(0.25);
  });
  test("at the goal: none", () => expect(named(solver(-400, -100, -200, -100))("none")).toBeGreaterThan(0.85));
});

describe("like for like", () => {
  const f2ls = (ms: number, turns: number): Trial[] => Array.from({ length: SETS * REPS }, (_, i) => ({ task: "f2l", at: i, set: Math.floor(i / REPS), ms, turns }));
  const { run, rows } = madeUpCheckup(solver(0, 0, 0, 0), 1);
  const rest = run.trials.filter((t) => t.task !== "f2l");
  const skills = (f: Trial[]) => measure([...rest, ...f], rows, 12).skills;

  test("a shorter F2L at the same speed is no faster hand", () => {
    const [short, long] = [skills(f2ls(27 * 130, 28)), skills(f2ls(33 * 130, 34))];
    expect(short.hands.ms).toBeCloseTo(long.hands.ms, 5);
    expect(short.pairs.ms).toBeCloseTo(long.pairs.ms, 5);
  });
  test("the gap before the first pair is not finding pairs: an F2L turned in solves as in the test leaves nothing over", () => {
    // the first pair waited for, then all four turned without a stop; a gap up to 300 ms is stored as turning
    const same = rows.map((r) => ({ ...r, pairs: r.pairs.map((p, i) => ({ ...p, look: i ? 0 : 400 })), parts: { ...r.parts, f2l_wait: 400, f2l_turn: 300 + 31 * 130 } }));
    expect(measure([...rest, ...f2ls(27 * 130, 28)], same, 12).skills.pairs.ms).toBeCloseTo(0, 5);
  });
  test("the skills are the solve, but for mistakes in the last layer", () => {
    const m = measure(run.trials, rows.map((r) => ({ ...r, ms: 1 })), 12);
    const all = rows.map((r) => Object.values(r.parts).reduce((a, x) => a + x, 0));
    expect(Math.abs(Object.values(m.skills).reduce((a, e) => a + e.ms, 0) - all.reduce((a, x) => a + x, 0) / all.length)).toBeLessThan(200);
  });
  test("a cross given up is a plan lost, and its time says nothing about the hands", () => {
    const good = Array.from({ length: CROSSES }, (_, i): Trial => ({ task: "cross", at: i, ms: 1200, turns: 7, stopMs: 200 }));
    const one = [...good.slice(1), { task: "cross", at: 9, ms: 300, turns: 3, stopMs: 801, gaveUp: true } as Trial];
    expect(knownCross(one, 12)).toMatchObject({ clean: CROSSES - 2, of: CROSSES - 1, known: { ms: 1200 } });
  });
});

describe("the last layer is asked only where it may be the limit", () => {
  const asked = (s: Solver) => {
    let n = 0;
    for (let i = 0; i < 200; i++) if (lastLayerMatters(madeUpCheckup(s, i + 1).rows, 12)) n++;
    return n / 200;
  };
  test("it is: always", () => {
    expect(asked(solver(300, 150, 300, 2000))).toBe(1);
    expect(asked(solver(300, 150, 300, 1300))).toBe(1);
  });
  test("it is not: hardly ever", () => {
    expect(asked(solver(3000, 150, 300, 150))).toBeLessThan(0.05);
    expect(asked(solver(300, 150, 2500, 150))).toBeLessThan(0.05);
    expect(asked(solver(300, 2000, 300, 150))).toBeLessThan(0.05);
  });
});

describe("why the last layer is seen late", () => {
  const says = (lookMs: number, spread: number) =>
    lookSays(Array.from({ length: 8 }, (_, c) => [false, true].map((again) => ({ task: "ll" as const, at: 0, case: c, again, ok: true, ms: 1, lookMs: 400 + (again ? 0 : lookMs + (c % 2 ? spread : -spread)) }))).flat());
  test("only when it is sure", () => {
    expect([says(1300, 300), says(250, 200), says(750, 300), lookSays([])]).toEqual(["unknown", "late", null, null]);
  });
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
    expect(leftText({ ...r, trials: r.trials.slice(0, -1) })).toBe("1 minute is left");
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
      const { state, way } = drawF2l(frame, r.next);
      const v = view(state, frame);
      // from any last layer the same turns lead to the same F2L: what solves the one, solves the other
      expect(parseAlg(way).length).toBeLessThanOrEqual(13);
      const other = applyMoves(decodeState(ll[i].state)!, way);
      const solution = formatAlg(invert(parseAlg(way)));
      expect(checks.f2lSolved(view(applyMoves(other, solution), frame))).toBe(true);
      expect(checks.crossSolved(view(other, frame))).toBe(true);
      expect(f2lTurns(view(other, frame))).toBe(f2lTurns(v));
      expect(checks.crossSolved(v)).toBe(true);
      expect(checks.solvedPairs(v)).toEqual([]);
      expect(Math.abs(f2lTurns(v)! - USUAL_TURNS)).toBeLessThanOrEqual(TURNS_OFF);
    }
  }, 120_000);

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
      if (d!.way === way) n++;
    }
    return n / 200;
  };
  const before = solver(300, 150, 2500, 150);
  test("nothing changed: said so, nearly always", () => expect(share(before, before, null)).toBeGreaterThan(0.85));
  test("against the same solves: no comparison", () => {
    const [a, b] = [made(before, 1), made(before, 2)];
    expect(comparedWith({ ...b, from: 500 }, { ...a, at: 500 })).toBeNull();
    expect(changeText(null, "1 May")).toBe("To see a change since 1 May it needs 25 new solves.");
  });
  test("1.8 s of finding pairs gone: seen", () => expect(share(before, solver(300, 150, 700, 150), "better")).toBeGreaterThan(0.9));
});

describe("the words", () => {
  test("not your hands: only where the hands are near the goal", () => {
    const c = made(solver(300, 150, 2500, 150), 1);
    const hands = (over: number) => ({ ...c, limit: "pairs" as const, skills: { ...c.skills, hands: { ...c.skills.hands, ms: c.skills.hands.goalMs + over } } });
    expect(headline(hands(200))).toBe("Finding the pairs is the limit, not your hands");
    expect(headline(hands(1100))).toBe("Finding the pairs holds you back more than your hands");
  });
  test("a sentence with both numbers for every limit, and never an odd value", () => {
    for (const s of [solver(3000, 150, 300, 150), solver(300, 150, 2500, 150), solver(300, 2000, 300, 150), solver(300, 2000, 300, 150, { loses: 1 }), solver(300, 150, 300, 2000), solver(1500, 500, 500, 500), solver(300, 900, 900, 900), solver(-400, -100, -200, -100)])
      for (let i = 1; i < 12; i++) {
        const c = made(s, i);
        const text = [headline(c), because(c), reason(c) ?? "", changeText(comparedWith(c, made(s, i + 50)), "1 May")].join(" ");
        expect(text).not.toMatch(/NaN|undefined|null|[^b]-\d|Infinity/);
      }
  });
  test("still getting faster at the end: said instead of too close to call", () => {
    const c = Array.from({ length: 40 }, (_, i) => made(solver(1800, 300, 1300, 300, { forgets: 0.75 }), i + 1)).filter((x) => x.limit === null && x.facts.f2l.learningMs > 300)[0];
    expect(because(c)).toMatch(/still getting faster at the end/);
  });
  test("pairs", () => {
    const c = Array.from({ length: 20 }, (_, i) => made(solver(300, 150, 2500, 150), i + 1)).find((x) => x.limit === "pairs")!;
    expect(because(c)).toMatch(/^Your hands can do an F2L in \d\.\d s\. In solves it takes \d\.\d s\. The rest is finding pieces(, and \d turns you do not need when you know it)?\.$/);
    expect(c.how).toEqual({ id: "f2l-pauses" });
  });
});
