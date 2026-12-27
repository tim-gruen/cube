import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { FRAMES, type State, applyMoves, checks, formatMove, invert, isSolved, parseAlg, reframe, solvedState, view } from "@wodzik/cubecore/core";
import { currentBoundaries } from "../../hooks/useSolveInsights";
import { syntheticHistory } from "../../testing/syntheticHistory";
import type { SolveRecord } from "../../types/solve";
import { rawOfSolve } from "../f2lPatterns/rows";
import { pairAt } from "../f2lPatterns/where";
import { physicalLetter } from "../insights/held";
import { readCross } from "../crossCoach/crossModel";
import { frameForBottom } from "../trainerCatalog";
import { crossIdea, crossStopAt, pieceJourney } from "./crossStops";
import { lastTurnOf } from "./lastStops";
import { type Measures, measure, praiseOf } from "./praise";
import { type SolveParts, stopsOf } from "./stops";
import { hasMoments, wantedFor } from "./wanted";

setDefaultTimeout(60_000);
const white = frameForBottom("U");
/** The cube from which these held turns solve it. */
const before = (held: string): State =>
  applyMoves(solvedState(), invert(parseAlg(held)).map((m) => physicalLetter(white, formatMove(m))).join(" "));

describe("the cross", () => {
  test("where it stopped: the edge that came next, its turns, and where it had been", () => {
    const tokens = ["F'", "R'", "D", "L2"];
    const s = crossStopAt(before(tokens.join(" ")), tokens, 2, white)!;
    expect(s.text).toMatch(/^What you had to know there: white-\w+, with D L2\. Before the first turn it was on top on the left\.$/);
    expect(s.edges).toEqual(["L"]);
    expect(s.steps.map((x) => [x.from, x.to])).toEqual([[0, 2], [2, 4]]);
  });
  test("only the turn home was left", () => {
    const tokens = ["R2", "L2", "D'"];
    expect(crossStopAt(before(tokens.join(" ")), tokens, 2, white)!.text).toContain("only D' was left");
  });
  test("a wrongly turned edge on top is said to be one", () => {
    let flipped = 0;
    for (const a of ["R", "F'", "L"])
      for (const b of ["U", "U'", "F", "L'"]) for (const c of ["F2", "F", "R'", "L"]) {
        const tokens = [a, b, c];
        const start = before(tokens.join(" "));
        const s = crossStopAt(start, tokens, 2, white)!;
        if (s.edges.length !== 1) continue;
        const at = readCross(reframe(start, white))![["R", "F", "L", "B"].indexOf(s.edges[0])];
        expect(s.text.includes("the wrong way round")).toBe(at >> 1 < 8 && at % 2 === 1);
        flipped += Number(s.text.includes("the wrong way round"));
      }
    expect(flipped).toBeGreaterThan(0);
  });
  test("the idea is one of the trainer's, about this cross", () => {
    const tokens = ["R2", "L2"];
    const idea = crossIdea(before("R2 L2"), tokens, white)!;
    expect(idea.text).toContain("can go in together");
    expect([...idea.edges].sort()).toEqual(["L", "R"]);
  });
  test("where the corner went is what the cube does", () => {
    const tokens = "F' R' D L2 U B2".split(" ");
    const start = before(`${tokens.join(" ")} R U' R' U L' U2 L`);
    for (const slot of checks.SLOTS) {
      const j = pieceJourney(start, tokens, slot, white)!;
      expect(j.text).toMatch(/^[A-Z].*\.$/);
      const places = [""].concat(tokens).reduce<State[]>((a, t) => [...a, a.length ? applyMoves(a.at(-1)!, t) : view(start, white)], []).map((v) => pairAt(v, slot)!);
      const last = places.at(-1)!;
      const edge = last.corner >= 12 && ["FR", "FL", "BL", "BR"][Math.floor(last.corner / 3) - 4] === slot;
      const at = places.map((p) => (edge ? p.edge >> 1 : Math.floor(p.corner / 3)));
      let still = 0;
      while (still < tokens.length && at[at.length - 1 - still] === at[at.length - 2 - still]) still++;
      expect(j.still).toBe(still);
    }
  });
});

describe("the last turn", () => {
  const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
  const timed = (tokens: string) => tokens.split(" ").flatMap((t) => (t.endsWith("2") ? [t[0], t[0]] : [t])).map((t, i) => ({ move: physicalLetter(white, t), relativeMs: i * 150 }));
  test("the sticker names it", () => {
    for (const last of ["U", "U'", "U2"]) {
      const l = lastTurnOf(before(`${T} ${last}`), timed(`${T} ${last}`), white, 200)!;
      expect([l.name, l.turn]).toEqual(["T", last]);
      expect(l.text).toContain(`always means ${last} at the end`);
      expect(isSolved(applyMoves(view(l.state, l.hold), l.tokens.join(" ")))).toBe(true);
    }
  });
  test("none, or no solve: nothing", () => {
    expect(lastTurnOf(before(T), timed(T), white, 200)).toBeNull();
    expect(lastTurnOf(before(`${T} U`), timed(`${T} U'`), white, 200)).toBeNull();
  });
});

const partsOf = (r: SolveRecord): SolveParts | null => {
  const bs = currentBoundaries(r);
  const f2l = rawOfSolve(r, bs);
  const cross = bs.find((b) => b.stage === "cross");
  return f2l && cross ? { f2l, scrambled: applyMoves(solvedState(), r.scramble), cross: r.moves.slice(0, cross.moveIndex + 1) } : null;
};

describe("what went well", () => {
  const h = syntheticHistory({ solves: 60, seed: 5, days: 6, endAt: Date.UTC(2026, 11, 26, 11) });
  const parts = h.solves.flatMap((s) => partsOf(s) ?? []);
  const all = parts.flatMap((p) => measure(p) ?? []);
  test("rare, with a reason, and the F2L shown is the one that was turned", () => {
    expect(all.length).toBeGreaterThan(40);
    const good = parts.flatMap((p, i) => praiseOf(p, all.filter((_, k) => k !== i)) ?? []);
    expect(good.length).toBeLessThan(0.25 * parts.length);
    for (const g of good) {
      expect(g.text.length).toBeGreaterThan(20);
      if (g.n === 4) expect(checks.f2lSolved(applyMoves(view(g.state, FRAMES[g.frameId]), g.show.tokens.join(" ")))).toBe(true);
    }
  });
  test("a smooth F2L among solves with stops is praised for what was different; without anything different it is not", () => {
    const p = parts.find((x) => measure(x))!;
    const m = measure(p)!;
    const smooth: SolveParts = { ...p, f2l: { ...p.f2l, moves: p.f2l.moves.map((x, i) => ({ ...x, relativeMs: (p.f2l.crossMs ?? 0) + 900 + i * 260 })) } };
    const other = (o: Partial<Measures>): Measures[] => Array.from({ length: 30 }, () => ({ ...m, longestMs: 1500, f2lMs: 60_000, firstMs: 0, ...o }));
    expect(praiseOf(smooth, other({ beatMs: 180 }))!.title).toBe("This F2L had no stop over 0.3 s.");
    expect(praiseOf(smooth, other({ beatMs: 180 }))!.text).toContain("slower than usual");
    expect(praiseOf(smooth, other({ beatMs: 260, turns: m.turns, ready: 3, rotations: 0 }))).toBeNull();
    // nothing rare about it, or too few solves to know
    expect(praiseOf(smooth, other({ beatMs: 180, longestMs: 200 }))).toBeNull();
    expect(praiseOf(smooth, other({ beatMs: 180 }).slice(0, 5))).toBeNull();
  });
});

describe("which moments show a weakness", () => {
  test("the day's subject finds smaller ones too", () => {
    const p = partsOf(syntheticHistory({ solves: 1, seed: 9, days: 1, endAt: Date.UTC(2026, 11, 26, 11) }).solves[0])!;
    const at = (gap: number): SolveParts => ({ ...p, cross: p.cross.map((m, i) => ({ ...m, relativeMs: i * 150 + (i >= 3 ? gap : 0) })) });
    const has = (s: SolveParts, about = false) => stopsOf(s, about ? wantedFor({ how: { id: "cross-stops" }, part: null }) : null).some((x) => x.kind === "cross-stop");
    expect([has(at(800)), has(at(450)), has(at(450), true), has(at(100), true)]).toEqual([true, false, true, false]);
  });
  test("a weakness with nothing to look at has no button", () => {
    expect(hasMoments({ how: { id: "case-slow" }, part: "pll_exec" })).toBe(false);
    for (const id of ["cross-stops", "plan-longer", "cross-swapped", "first-corner", "oll-before", "pll-see", "auf-last"] as const) expect(hasMoments({ how: { id }, part: null })).toBe(true);
    expect(wantedFor({ how: { id: "cross-swapped" }, part: "cross" }).idea).toBe("swapped");
  });
});
