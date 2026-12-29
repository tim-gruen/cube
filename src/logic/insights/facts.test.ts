import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import type { SolveRecord } from "../../types/solve";
import type { StageBoundary } from "../stageDetection/types";
import { computeFacts, idleSpans } from "./facts";
import { isSkip } from "./baselines";
import type { SolveFacts } from "./types";

const fixture = (name: string) => JSON.parse(readFileSync(join(import.meta.dir, "__fixtures__", name), "utf8"));
const solves = fixture("solves.json") as Record<"s1" | "s2" | "s4" | "s7" | "s9" | "s13" | "s16", SolveRecord>;
const allFacts = fixture("facts.json") as SolveFacts[];
const expected = fixture("expected.json");

const factsOf = (rec: SolveRecord) => {
  const f = computeFacts(rec);
  if (!f) throw new Error("no facts");
  return f;
};
const idleSum = (f: SolveFacts) => Object.values(f.budget.idle).reduce((a, x) => a + x, 0);

/** A CFOP record from (move, ms) pairs and the raw index each stage completed at (cross on D: U is the top layer). */
function synth(moves: [string, number][], ends: Partial<Record<string, number>>, extra: Partial<SolveRecord> = {}): SolveRecord {
  const order = ["cross", "f2l-1", "f2l-2", "f2l-3", "f2l-4", "oll", "pll", "auf"];
  const cfop: StageBoundary[] = order
    .filter((s) => ends[s] !== undefined)
    .map((s) => ({ stage: s, moveIndex: ends[s]!, timestampMs: ends[s]! >= 0 ? moves[ends[s]!][1] : 0, ...(s === "cross" ? { detail: "D" } : {}) }));
  return {
    id: `synth-${Math.random()}`,
    sessionId: "s",
    method: "CFOP",
    startMethod: "cube-move",
    stopMethod: "cube-solved",
    timerStartedAt: 0,
    firstMoveAt: 0,
    timeToFirstMoveMs: 0,
    endedAt: 1,
    timeMs: moves[moves.length - 1][1],
    scramble: "",
    scrambleMoves: [],
    moves: moves.map(([move, relativeMs]) => ({ move, relativeMs, timestamp: relativeMs })),
    reducedMoves: [],
    moveCount: moves.length,
    tps: 0,
    cfop,
    roux: [],
    lbl: [],
    isDNF: false,
    ...extra,
  } as SolveRecord;
}
/** One move per stage, 100 ms apart, with `oll` / `f2l-1` replaced by the given moves. */
function stagesWith(at: "oll" | "f2l-1", run: string[]): SolveRecord {
  const stages = ["cross", "f2l-1", "f2l-2", "f2l-3", "f2l-4", "oll", "pll"];
  const moves: [string, number][] = [];
  const ends: Record<string, number> = {};
  for (const s of stages) {
    for (const m of s === at ? [...run, "F"] : ["R"]) moves.push([m, (moves.length + 1) * 100]);
    ends[s] = moves.length - 1;
  }
  return synth(moves, ends);
}

describe("computeFacts — fixtures", () => {
  for (const k of ["s1", "s2", "s4", "s7", "s9", "s13", "s16"] as const) {
    it(`${k} equals facts.json and its idle spans`, () => {
      const f = factsOf(solves[k]);
      expect(f).toEqual(allFacts.find((x) => x.id === solves[k].id)!);
      expect(idleSpans(solves[k], f)).toEqual(expected[k].idleSpans);
    });
  }

  it("partition: turning + mistakes + idle = time; per unit look + auf + pause + turn + mistake = total", () => {
    for (const f of allFacts) {
      expect(f.budget.turningMs + f.budget.mistakesMs + idleSum(f)).toBe(f.timeMs);
      for (const u of f.units) expect(u.lookMs + u.aufMs + u.pauseMs + u.turnMs + u.mistakeMs).toBe(u.totalMs);
    }
  });

  it("solve 13: budget, one undo, pair looks, PLL range", () => {
    const f = factsOf(solves.s13);
    expect(f.budget.turningMs).toBe(8755);
    expect(f.budget.mistakesMs).toBe(820);
    expect(f.budget.idle).toMatchObject({ cross_pause: 84, f2l_between: 3452, f2l_inside: 0, oll_recog: 492, pll_recog: 741, ll_inside: 51, auf: 4 });
    expect(f.units.find((u) => u.id === "pll")!.aufMs).toBe(4);
    expect(f.mistakes).toEqual([{ kind: "undo", unit: "f2l-2", fromMove: 15, toMove: 16, fromMs: 3938, toMs: 4758, ms: 820 }]);
    expect(f.units.filter((u) => u.group === "f2l").map((u) => u.lookMs)).toEqual([724, 1116, 780, 832]);
    const pll = f.units.find((u) => u.id === "pll")!;
    expect([pll.startMove, pll.endMove]).toEqual([51, 71]);
  });

  it("solve 1: PLL Ab fell apart — went wrong at move 4 (L' instead of L2), Rb played cleanly from raw 112", () => {
    const f = factsOf(solves.s1);
    const pll = f.units.find((u) => u.id === "pll")!;
    expect(pll.broken).toBe(true);
    expect(pll.moves).toBe(63);
    expect(pll.alg).toEqual({ kind: "execution", alg: "F R' F L2 F' R F L2 F2", step: 4, expected: "L2", played: "L'", atMove: 59, finalCase: "Rb", slip: { alg: "F R' F L2 F' R F L2 F2", token: 3, right: "L2", made: "L'" } });
    expect(pll.aufMs).toBe(347);
    expect(f.mistakes).toEqual([{ kind: "broken", unit: "pll", fromMove: 58, toMove: 112, fromMs: expect.any(Number), toMs: expect.any(Number), ms: 16824 }]);
    expect(f.budget).toEqual({
      turningMs: 11834,
      mistakesMs: 16824,
      idle: { other: 0, cross_pause: 408, f2l_between: 780, f2l_inside: 344, oll_recog: 349, pll_recog: 452, auf: 347, ll_inside: 0, step_look: 0, step_inside: 0 },
    });
  });

  it("solve 4: one undo (PLL D' U U' D, 767 ms); the pair's last R' and OLL's first R are no undo", () => {
    const f = factsOf(solves.s4);
    expect(f.mistakes.map((m) => [m.kind, m.unit, m.fromMove, m.toMove, m.ms])).toEqual([["undo", "pll", 64, 67, 767]]);
    expect(f.units.find((u) => u.id === "oll")!.lookMs).toBe(500);
    expect(f.budget).toMatchObject({ turningMs: 9014, mistakesMs: 767 });
    expect(f.budget.idle).toMatchObject({ oll_recog: 500, auf: 0 });
  });

  it("solve 2: BL's pieces fell into BL twisted when L U' L' took the next pair's piece out: no pair mistake", () => {
    const f = factsOf(solves.s2);
    expect(f.mistakes.some((m) => m.kind === "twisted")).toBe(false);
    expect(f.units.find((u) => u.id === "f2l-3")!.pairMistake).toBeUndefined();
  });

  it("solve 7: pair FR misslotted into BR (0.95 s); the cross's U U' is a misturn, the top-layer searches are not mistakes", () => {
    const f = factsOf(solves.s7);
    expect(f.mistakes.find((m) => m.kind === "misslot")).toMatchObject({ pair: "FR", slot: "BR", fromMove: 16, toMove: 19, ms: 945 });
    const undos = f.mistakes.filter((m) => m.kind === "undo");
    expect(undos.map((m) => [m.unit, m.fromMove, m.toMove, m.top])).toEqual([["cross", 5, 6, true]]);
    for (const [a, b] of [[30, 31], [36, 37], [17, 18]]) expect(f.mistakes.some((m) => m.kind === "undo" && m.fromMove === a && m.toMove === b)).toBe(false);
  });

  it("solve 9: OLL's AUF U' U U — 3 turns, 0.76 s, cost 0.46 s", () => {
    const f = factsOf(solves.s9);
    expect(f.units.find((u) => u.id === "oll")!.auf).toEqual({ turns: 3, spanMs: 761, costMs: 461 });
  });

  it("solve 16: FR's pieces fell into FR twisted and lay there while BL was finished: the 0.81 s before FR is a wait", () => {
    const f = factsOf(solves.s16);
    expect(f.mistakes.some((m) => m.kind === "twisted")).toBe(false);
    expect(f.units.find((u) => u.id === "f2l-4")!.gapMs).toBeGreaterThan(800);
  });
});

describe("computeFacts — synthetic", () => {
  const cross2 = (gap: number) =>
    synth(
      [
        ["R", 100],
        ["F", 100 + gap],
      ],
      { cross: 1 }
    );

  it("a gap of exactly 300 ms is all turning; 301 ms leaves 1 ms waiting", () => {
    expect(factsOf(cross2(300)).budget.idle.cross_pause).toBe(0);
    expect(factsOf(cross2(301)).budget.idle.cross_pause).toBe(1);
  });

  const undosIn = (seq: string[]) => {
    const rec = synth(
      seq.map((m, i) => [m, (i + 1) * 100] as [string, number]),
      { cross: seq.length - 1 }
    );
    return factsOf(rec).mistakes.filter((m) => m.kind === "undo").length;
  };
  it("undo: R R' is one; a slice (R L') is none; R R' R is one; R U R' is none", () => {
    expect(undosIn(["R", "R'"])).toBe(1);
    expect(undosIn(["R", "L'"])).toBe(0);
    expect(undosIn(["R", "R'", "R"])).toBe(1);
    expect(undosIn(["R", "U", "R'"])).toBe(0);
  });

  const aufIn = (at: "oll" | "f2l-1", run: string[]) => factsOf(stagesWith(at, run)).mistakes.filter((m) => m.kind === "auf");
  it("AUF fumble: U U' and U U U at the start of OLL are; U U and a single U are not", () => {
    expect(aufIn("oll", ["U", "U'"])).toHaveLength(1);
    expect(aufIn("oll", ["U", "U", "U"])).toHaveLength(1);
    expect(aufIn("oll", ["U", "U"])).toHaveLength(0);
    expect(aufIn("oll", ["U"])).toHaveLength(0);
  });
  it("AUF fumble: the same runs at the start of a pair are not (U U' there is an undo)", () => {
    expect(aufIn("f2l-1", ["U", "U'"])).toHaveLength(0);
    expect(aufIn("f2l-1", ["U", "U", "U"])).toHaveLength(0);
    expect(factsOf(stagesWith("f2l-1", ["U", "U'"])).mistakes.map((m) => m.kind)).toEqual(["undo"]);
  });
  it("an AUF fumble's gaps are mistakes, not turning", () => {
    const f = factsOf(stagesWith("oll", ["U", "U'"]));
    expect(f.mistakes[0]).toMatchObject({ kind: "auf", unit: "oll", ms: 100 });
    expect(f.budget.mistakesMs).toBe(100);
    expect(f.budget.turningMs + f.budget.mistakesMs + idleSum(f)).toBe(f.timeMs);
  });

  it("manual start (solve 13 shifted by 800 ms): its own population, the pick-up is the cross's look", () => {
    const s = solves.s13;
    const shifted: SolveRecord = {
      ...s,
      startMethod: "spacebar",
      timeMs: s.timeMs + 800,
      moves: s.moves.map((m) => ({ ...m, relativeMs: m.relativeMs + 800 })),
      cfop: s.cfop.map((b) => ({ ...b, timestampMs: b.timestampMs + 800 })),
    };
    const a = factsOf(s);
    const f = factsOf(shifted);
    expect(f.population).toBe("CFOP|0|manual");
    const cross = f.units.find((u) => u.id === "cross")!;
    expect(cross.lookMs).toBe(500);
    expect(f.budget.idle.cross_pause).toBe(584);
    expect(f.budget.turningMs).toBe(a.budget.turningMs + 300);
    expect({ ...f.budget.idle, cross_pause: 0 }).toEqual({ ...a.budget.idle, cross_pause: 0 });
    expect(f.units.slice(1)).toEqual(a.units.slice(1));
    expect(f.mistakes).toEqual(a.mistakes.map((m) => ({ ...m, fromMs: m.fromMs + 800, toMs: m.toMs + 800 })));
  });

  it("a skipped unit (two stages done by one move) has no moves and no time; the sums hold", () => {
    const moves: [string, number][] = ["R", "F", "U", "B", "L", "D", "R"].map((m, i) => [m, (i + 1) * 400]);
    const f = factsOf(synth(moves, { cross: 0, "f2l-1": 1, "f2l-2": 2, "f2l-3": 3, "f2l-4": 3, oll: 4, pll: 5, auf: 6 }));
    const u = f.units.find((x) => x.id === "f2l-4")!;
    expect(u.startMove).toBeNull();
    expect(u.totalMs).toBe(0);
    expect(u.reached).toBe(true);
    expect(f.budget.turningMs + f.budget.mistakesMs + idleSum(f)).toBe(f.timeMs);
    for (const x of f.units) expect(x.lookMs + x.aufMs + x.pauseMs + x.turnMs + x.mistakeMs).toBe(x.totalMs);
  });

  it("an xcross (cross and pair 1 end on the same move): both flagged, the pair no skip; the sums hold (A2)", () => {
    const moves: [string, number][] = ["R", "F", "U", "B", "L", "D", "R"].map((m, i) => [m, (i + 1) * 400]);
    const f = factsOf(synth(moves, { cross: 1, "f2l-1": 1, "f2l-2": 2, "f2l-3": 3, "f2l-4": 4, oll: 5, pll: 6 }));
    const u = (id: string) => f.units.find((x) => x.id === id)!;
    expect(u("cross")).toMatchObject({ xcross: true, startMove: 0, endMove: 1 });
    expect(u("f2l-1")).toMatchObject({ xcross: true, startMove: null, reached: true });
    expect(isSkip(u("f2l-1"))).toBe(false);
    expect(u("f2l-2").xcross).toBeUndefined();
    expect(f.budget.turningMs + f.budget.mistakesMs + idleSum(f)).toBe(f.timeMs);
    // a plain cross: nothing flagged
    const g = factsOf(synth(moves, { cross: 0, "f2l-1": 1, "f2l-2": 2, "f2l-3": 3, "f2l-4": 4, oll: 5, pll: 6 }));
    expect(g.units.some((x) => x.xcross)).toBe(false);
  });

  it("no PLL boundary: later units not reached, their waiting goes to other", () => {
    const moves: [string, number][] = ["R", "F", "U", "B", "L", "D", "R", "F"].map((m, i) => [m, (i + 1) * 400]);
    const f = factsOf(synth(moves, { cross: 0, "f2l-1": 1, "f2l-2": 2, "f2l-3": 3, "f2l-4": 4, oll: 5 }));
    expect(f.units.find((x) => x.id === "pll")!.reached).toBe(false);
    expect(f.units.find((x) => x.id === "pll")!.startMove).toBeNull();
    // moves 6 and 7: 100 ms waiting each, outside any unit
    expect(f.budget.idle.other).toBe(200);
    expect(f.budget.turningMs + f.budget.mistakesMs + idleSum(f)).toBe(f.timeMs);
  });

  // addendum 6.2 G: the top-layer search rule (M4)
  const pair = (ms: [string, number][]) => {
    const moves: [string, number][] = [["R", 100], ...ms];
    return factsOf(synth(moves, { cross: 0, "f2l-1": moves.length - 1 }));
  };
  it("M4: U … U' in a pair with a 600 ms closing gap is searching — no mistake, 300 ms waiting", () => {
    const f = pair([["F", 200], ["U", 300], ["U'", 900], ["B", 1000]]);
    expect(f.mistakes).toEqual([]);
    expect(f.budget.idle.f2l_inside).toBe(300);
  });
  it("M4: the same with a 200 ms closing gap is a misturn — an undo of top-layer turns", () => {
    const f = pair([["F", 200], ["U", 300], ["U'", 500], ["B", 600]]);
    expect(f.mistakes.map((m) => [m.kind, m.fromMove, m.toMove, m.top])).toEqual([["undo", 2, 3, true]]);
  });
  it("M4: U F F' U' with gaps 368 / 48 / 1144 — one undo, F F' (the outer U … U' is searching)", () => {
    const f = pair([["B", 200], ["U", 300], ["F", 668], ["F'", 716], ["U'", 1860], ["L", 1960]]);
    expect(f.mistakes.map((m) => [m.kind, m.fromMove, m.toMove, m.ms])).toEqual([["undo", 3, 4, 348]]);
  });
  it("the last pair move and OLL's inverse first move are no undo (different units)", () => {
    const moves: [string, number][] = ["R", "F", "B", "L", "R'"].map((m, i) => [m, (i + 1) * 400]);
    moves.push(["R", 2400], ["F", 2500], ["U", 2600]);
    const f = factsOf(synth(moves, { cross: 0, "f2l-1": 1, "f2l-2": 2, "f2l-3": 3, "f2l-4": 4, oll: 6, pll: 7 }));
    expect(f.mistakes.filter((m) => m.kind === "undo")).toEqual([]);
    expect(f.units.find((u) => u.id === "oll")!.lookMs).toBe(100); // R' … R: 400 ms, the OLL's look
  });

  // addendum 6.2 H: AUF facts
  it("AUF: OLL starting U U (gaps 90, 520) — 2 turns, 220 ms of AUF waiting, no fumble", () => {
    const moves: [string, number][] = ["R", "F", "B", "L", "F"].map((m, i) => [m, (i + 1) * 100]);
    moves.push(["U", 1000], ["U", 1090], ["R", 1610], ["F", 1710], ["B", 1810]);
    const f = factsOf(synth(moves, { cross: 0, "f2l-1": 1, "f2l-2": 2, "f2l-3": 3, "f2l-4": 4, oll: 8, pll: 9 }));
    const oll = f.units.find((u) => u.id === "oll")!;
    expect(oll.auf).toEqual({ turns: 2, spanMs: 610, costMs: 220 });
    expect(oll.aufMs).toBe(220);
    expect(f.mistakes).toEqual([]);
    expect(f.budget.idle.auf).toBe(220);
  });
  it("AUF: a PLL skip (the PLL boundary at OLL's, an AUF U' after 700 ms) — its look is AUF, not PLL recognition", () => {
    const moves: [string, number][] = ["R", "F", "B", "L", "F", "R"].map((m, i) => [m, (i + 1) * 100]);
    moves.push(["U'", 1300]);
    const f = factsOf(synth(moves, { cross: 0, "f2l-1": 1, "f2l-2": 2, "f2l-3": 3, "f2l-4": 4, oll: 5, pll: 5, auf: 6 }));
    expect(f.budget.idle.auf).toBe(400);
    expect(f.budget.idle.pll_recog).toBe(0);
    expect(f.units.find((u) => u.id === "pll")!.aufMs).toBe(400);
  });

  it("an unknown method or a solve without moves has no facts", () => {
    expect(computeFacts({ ...solves.s13, method: "unknown" })).toBeNull();
    expect(computeFacts({ ...solves.s13, moves: [] })).toBeNull();
  });
});
