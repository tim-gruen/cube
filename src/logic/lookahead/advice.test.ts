/**
 * A coach must not blame what it taught. Solvers who do what the app says go
 * through every judge that says something about an F2L: the three steps of the
 * drill, the rows and habits over many (drills and solves), the "fewer turns"
 * drill. And the other way round: what is planted has to be found still.
 *
 * Counted once over 588 F2Ls for each kind of advice (docs/coach/03-advice.md);
 * here fewer of the lesser ones, to be done in time.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { type Frame, applyMoves, checks, formatAlg, invert, parseAlg, solvedState } from "@wodzik/cubecore/core";
import { ADVICE, type Advice, type Followed, NAMES_PAIR, type Spoil, criticism, follow, spoil, timed } from "../../testing/adviceTaker";
import { rng } from "../../testing/syntheticHistory";
import { knownWays } from "../../services/f2lPatterns";
import { patterns } from "../f2lPatterns/patterns";
import { type RawF2l, rowOf } from "../f2lPatterns/rows";
import { frameForBottom } from "../trainerCatalog";
import { judgeFree } from "./free";
import { judge } from "./judge";

setDefaultTimeout(300_000);
const known = knownWays();
const some = (advice: Advice, n: number, from = 1): Followed[] => {
  const out: Followed[] = [];
  for (let seed = from; out.length < n; seed++) {
    const f = follow(advice, seed);
    if (f) out.push(f);
  }
  return out;
};
/** What is said, and against how many of them. */
function said(advice: Advice, n: number): Record<string, number> {
  const out: Record<string, number> = {};
  some(advice, n).forEach((f, i) => {
    const r = rng(i);
    for (const x of [...criticism(f, [170, 250, 500][i % 3], r.next), ...criticism(f, 300, r.next, "slow end")]) {
      if (x.endsWith("an easier pair") && !NAMES_PAIR.has(advice)) continue;
      out[x] = (out[x] ?? 0) + 1;
    }
  });
  return out;
}
const row = (f: Followed, src: "drill" | "solve", ms: number, look?: (k: number) => number, i = 0) => {
  const raw: RawF2l = { id: String(i), at: i, src, pace: src === "drill" ? 60_000 / ms : null, start: f.start, frame: f.frame, moves: timed(f, ms, look), crossMs: src === "solve" ? -ms : null, rotations: [], grip: () => f.held };
  return rowOf(raw, known)!;
};
const beat = (f: Followed, look?: (k: number) => number) => judge({ start: f.start, frame: f.frame, known, moves: timed(f, 400, look), pace: 150, usualTurns: 60 });

describe("what the app teaches is not held against anybody", () => {
  test("the way shown for every pair, 500 F2Ls", () => expect(said("way", 500)).toEqual({}));
  for (const a of ["good", "listed", "chosen", "trick", "easy", "rule", "back"] as const) test(a, () => expect(said(a, 120)).toEqual({}));
  test("the example solve", () => expect(said("example", 120)).toEqual({}));
  test("a long algorithm of the app's sets may be called long, never turns for nothing", () => {
    const about = Object.keys(said("sets", 120));
    expect(about.filter((x) => !x.endsWith("a better way"))).toEqual([]);
  });
  test("no habit is made of it", () => {
    for (const a of ADVICE.filter((x) => x !== "sets"))
      for (const src of ["drill", "solve"] as const) {
        const rows = some(a, 120).map((f, i) => row(f, src, src === "drill" ? 400 : 250, undefined, i)).reverse();
        expect({ a, src, says: patterns(rows).statements }).toEqual({ a, src, says: [] });
      }
  });
  test("R U2 R2 U' R2 U' R': with the slot beside it empty the pair is in at its fifth turn, the rest is still the algorithm", () => {
    const way = "R U2 R2 U' R2 U' R'";
    const next = "U F' U' F";
    const frame: Frame = frameForBottom("D");
    const start = applyMoves(solvedState(), formatAlg(invert(parseAlg(`${way} ${next}`))));
    const early = applyMoves(start, "R U2 R2 U' R");
    expect(checks.crossSolved(early) && checks.pairSolved(early, "BR") && !checks.pairSolved(early, "FR")).toBe(true);
    const f: Followed = { start, frame, held: frame, pairs: [{ slot: "BR", tokens: way.split(" ") }, { slot: "FR", tokens: next.split(" ") }] };
    expect(beat(f)).toMatchObject({ passed: true, lost: [] });
    expect(criticism(f, 250, () => 0.5)).toEqual([]);
  });
});

describe("what is planted is found", () => {
  const caught = (how: Spoil, n = 120) => {
    const all = some("way", n).map((f, i) => spoil(f, 1 + (i % 3), how));
    return { drill: all.filter((f) => beat(f).lost.length).length / n, solve: all.filter((f) => row(f, "solve", 250).pairs.some((p) => p.lost)).length / n };
  };
  test("a piece taken out and put back for nothing", () => {
    const c = caught("undone");
    expect(c.drill).toBeGreaterThan(0.97);
    expect(c.solve).toBeGreaterThan(0.97);
  });
  test("the top to and fro, where it does not run into the way's own first turn", () => {
    const c = caught("to-and-fro");
    expect(c.drill).toBeGreaterThan(0.65);
    expect(c.solve).toBeGreaterThan(0.65);
  });
  test("a wait before a pair, in the drill and in a solve", () => {
    some("way", 60).forEach((f, i) => {
      const at = 1 + (i % 3);
      const look = (k: number) => (k === at ? 2500 : 0);
      expect(beat(f, look).passed).toBe(false);
      expect(row(f, "solve", 250, look).pairs.some((p) => p.stop)).toBe(true);
      // two at a time: a wait before the second one
      const two = judgeFree({ start: f.start, frame: f.frame, known, step: "two", moves: timed(f, 400, (k) => (k === 1 ? 2500 : 0)) });
      expect(two.passed).toBe(false);
    });
  });
  test("an easier pair passed over", () => {
    const n = some("good", 200).filter((f) => row(f, "solve", 250).pairs.some((p) => p.choice?.passed)).length;
    expect(n).toBeGreaterThan(15);
  });
});
