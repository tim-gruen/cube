import { describe, expect, test } from "bun:test";
import { type Face, type Frame, type State, applyMoves, checks, encodeState, formatMove, invertMove, parseAlg, solvedState, view } from "@wodzik/cubecore/core";
import type { FirstPair, TrainerAttempt } from "../../types/trainer";
import type { CoachedSolution, CrossComparison } from "../../services/crossCoach";
import { BOTTOM_COLOURS, doneLocally, frameForBottom, trainerById } from "../trainerCatalog";
import { coachSays } from "./coachSays";
import { crossPart, firstWait, keepsMark, pairLine, pairText, readFirstPair, readPairs, tighterWait, whereWasThePair } from "./firstPair";
import { DEFAULT_PASS_MARK, advice, countsAsPass, misses, passes, verdict } from "./passMark";

const D = frameForBottom("D");
const inverse = (alg: string) => parseAlg(alg).reverse().map((m) => formatMove(invertMove(m))).join(" ");
/** Cross done, only the front right pair in. */
const DONE = applyMoves(solvedState(), "L' U' L L U L' B' U' B U B U2 B'");
const CROSS = "F' D R2 D'";
const PAIR = "R U R'";
/** The case that `CROSS`, then `PAIR`, brings to DONE. */
const caseFor = (pair = PAIR, cross = CROSS): State => applyMoves(applyMoves(DONE, inverse(pair)), inverse(cross));
/** "F' R:900" — a move, and the time since the one before (120 ms). Half turns are two quarters, as a cube reports them. */
const turns = (text: string) => {
  let t = 5000;
  return text.split(" ").flatMap((x) => {
    const [m, gap] = x.split(":");
    const one = (move: string, ms: number) => ({ move, timestamp: (t += ms), relativeMs: t - 5120, phase: "active" as const });
    return m.endsWith("2") ? [one(m[0], Number(gap ?? 120)), one(m[0], 120)] : [one(m, Number(gap ?? 120))];
  });
};
const heldToPhysical = (held: string, frame: Frame) => held.replace(/[URFDLB]/g, (f) => frame.face[f as Face]);
/** After R U' R' out of the front right slot. */
const WHERE = "When the cross was done, its corner was on top between {F} and {R} and its edge on top on the {B} side.";
const read = (text: string, pair = PAIR): FirstPair => readFirstPair(turns(text), caseFor(pair), D)!;

describe("the case these tests use", () => {
  test("has one pair, and only at the end", () => {
    expect(checks.solvedPairs(view(DONE, D))).toEqual(["FR"]);
    const crossOnly = applyMoves(caseFor(), CROSS);
    expect(checks.crossSolved(view(crossOnly, D))).toBe(true);
    expect(checks.solvedPairs(view(crossOnly, D))).toEqual([]);
    const def = trainerById("cross-pair")!;
    expect(doneLocally(def, crossOnly, D, "", [])).toBe(false);
    expect(doneLocally(def, DONE, D, "", [])).toBe(true);
  });
});

describe("the first turn of the pair", () => {
  test("straight on: the wait is from the last cross turn to it", () => {
    expect(read("F' D R2 D' R:700 U R'")).toEqual({ crossTurns: 5, crossMoves: 4, crossMs: 480, slots: ["FR"], startTurn: 5, waitMs: 700 });
  });
  test("turning the top to look around is not a start", () => {
    expect(read("F' D R2 D' U:300 U':500 R:600 U R'")).toMatchObject({ startTurn: 7, waitMs: 1400 });
    // looked, and the top stayed turned: the pair that follows from there
    expect(read("F' D R2 D' U:300 R:900 U R'", "U R U R'")).toMatchObject({ startTurn: 6, waitMs: 1200 });
  });
  test("a top turn that runs on into it is its first turn", () => {
    expect(read("F' D R2 D' U:300 R U R'", "U R U R'")).toMatchObject({ startTurn: 5, waitMs: 300 });
    expect(read("F' D R2 D' U2:300 R U R'", "U2 R U R'")).toMatchObject({ startTurn: 5, waitMs: 300 });
  });
  test("of several top turns only the last can belong to it", () => {
    expect(read("F' D R2 D' U:300 U' U:250 R U R'", "U R U R'")).toMatchObject({ startTurn: 7, waitMs: 670 });
  });
  test("a turn taken back is not a start, also with the top turned meanwhile", () => {
    expect(read("F' D R2 D' L:200 L' R:800 U R'")).toMatchObject({ startTurn: 7, waitMs: 1120 });
    expect(read("F' D R2 D' L:200 L' U L L' R:800 U R'", "U R U R'")).toMatchObject({ startTurn: 10 });
  });
  test("an xcross has no wait, which is not a wait of 0", () => {
    const p = readFirstPair(turns("R D"), applyMoves(DONE, "D' R'"), D)!;
    expect(p).toMatchObject({ crossTurns: 2, startTurn: null, waitMs: null, slots: ["FR"] });
  });
  test("half turns of opposite sides made at once are two moves of the cross", () => {
    const cross = "F' R2 L2 D'";
    const moves = turns("F' R L R L D' R:700 U R'");
    expect(readFirstPair(moves, caseFor(PAIR, cross), D)).toMatchObject({ crossTurns: 6, crossMoves: 4, startTurn: 6, waitMs: 700 });
  });
  test("no cross, no answer", () => {
    expect(readFirstPair(turns("U"), caseFor(), D)).toBeNull();
  });
});

const make = (text: string, over: Partial<TrainerAttempt> = {}, pair = PAIR): TrainerAttempt => {
  const moves = turns(text);
  const p = { ...read(text, pair), maxWaitMs: 800 };
  return {
    id: "a", endedAt: 1, type: "cross-pair", face: "D", frameId: D.id, targetLength: 4, scramble: "", timeMs: moves.at(-1)!.timestamp - moves[0].timestamp,
    moves, moveCount: 7, optimalLength: 4, overhead: p.crossMoves - 4, longestPauseMs: 120, isDNF: false, trainMode: "plan",
    caseState: encodeState(caseFor(pair))!, firstPair: p, ...over,
  };
};

describe("the mark and the words", () => {
  test("in time: passed, and the pair is named by its colours", () => {
    const a = make("F' D R2 D' R:700 U R'");
    expect(passes(a, DEFAULT_PASS_MARK)).toBe(true);
    expect(verdict(a, DEFAULT_PASS_MARK)).toEqual({ head: "Passed", why: `${pairText(a).replace("the", "The")} started 0.7 s after the cross.`, passed: true });
    expect(pairText(a)).toMatch(/^the (green|red)-(green|red) pair$/);
  });
  test("too long a wait does not pass, and says where the pair was", () => {
    const a = make("F' D R2 D' R:1300 U R'");
    expect(misses(a, DEFAULT_PASS_MARK)).toEqual(["wait"]);
    expect(verdict(a, DEFAULT_PASS_MARK).why).toContain("started 1.3 s after the cross");
    expect(advice(a, DEFAULT_PASS_MARK)).toMatch(/^After your cross the \w+-\w+-\w+ corner is (on top between \w+ and \w+|in the \w+-\w+ slot)\. Watch it while the cross goes in\.$/);
    expect(whereWasThePair(a)).toMatch(/^When the cross was done, its corner was .* and its edge .*\.$/);
  });
  test("where it was is true for every bottom colour: the pieces with those colours are there", () => {
    for (const [face] of BOTTOM_COLOURS) {
      const frame = frameForBottom(face);
      // The same case and turns, as someone holding it that way does them.
      const own = (held: string) => heldToPhysical(held, frame);
      const done = applyMoves(solvedState(), own("L' U' L L U L' B' U' B U B U2 B'"));
      const start = applyMoves(applyMoves(done, own(inverse("R U R'"))), own(inverse(CROSS)));
      const moves = turns(own("F' D R2 D' R:1300 U R'"));
      const p = readFirstPair(moves, start, frame)!;
      expect(p).toMatchObject({ slots: ["FR"], waitMs: 1300 });
      const a = { frameId: frame.id, caseState: encodeState(start)!, moves, firstPair: p };
      const name = (side: string) => BOTTOM_COLOURS.find(([f]) => f === frame.face[side as "F"])![1].toLowerCase();
      expect(whereWasThePair(a)).toBe(WHERE.replace(/\{(\w)\}/g, (_, x) => name(x)));
    }
  });
  test("a pause in the cross and a long cross still count, and come with the cross's number", () => {
    expect(misses(make("F' D R2 D' R:700 U R'", { longestPauseMs: 900 }), DEFAULT_PASS_MARK)).toEqual(["pause"]);
    const long = make("F' D R2 D' R:700 U R'", { overhead: 3 });
    expect(verdict(long, DEFAULT_PASS_MARK).why).toBe("The cross was 3 moves longer than needed.");
  });
  test("an xcross passes however long its cross was, unless it was looked up", () => {
    const a = make("F' D R2 D' R:700 U R'", { overhead: 5, longestPauseMs: 900 });
    a.firstPair = { ...a.firstPair!, startTurn: null, waitMs: null };
    expect(passes(a, DEFAULT_PASS_MARK)).toBe(true);
    expect(countsAsPass({ ...a, trainMode: "free" }, DEFAULT_PASS_MARK)).toBe(true);
    expect(passes({ ...a, hintUsed: true }, DEFAULT_PASS_MARK)).toBe(false);
    expect(verdict({ ...a, longestPauseMs: 100 }, DEFAULT_PASS_MARK).why).toMatch(/^XCross: the .* went in with the cross\.$/);
  });
  test("the cross alone, as the coach gets it", () => {
    const c = crossPart(make("F' D R2 D' R:700 U R'"));
    expect(c).toMatchObject({ type: "cross", moveCount: 4, timeMs: 480 });
    expect(c.moves.length).toBe(5);
    expect(c.firstPair).toBeUndefined();
  });
  test("the line: one gap with the wait, looking around is part of it", () => {
    const a = make("F' D R2 D' U:300 U':500 R:600 U R'");
    const line = pairLine(a, a.firstPair!, 500);
    expect(line.filter((x) => x.label).map((x) => x.label)).toEqual(["1.4 s"]);
    for (let i = 1; i < line.length; i++) expect(line[i].from).toBe(line[i - 1].to);
    expect(line.at(-1)).toMatchObject({ pair: true, turning: true });
  });
});

describe("cross + two pairs", () => {
  const FIRST = "R U R'";
  const SECOND = "L' U' L";
  /** Cross, front right, front left: the other two slots stay open. */
  const TWO = applyMoves(solvedState(), "B' U' B U B U2 B'");
  const start = applyMoves(applyMoves(applyMoves(TWO, inverse(SECOND)), inverse(FIRST)), inverse(CROSS));
  const def = trainerById("cross-pairs")!;
  const two = (text: string, over: Partial<TrainerAttempt> = {}): TrainerAttempt => {
    const moves = turns(text);
    const p = readPairs(moves, start, D, 2);
    if (p.firstPair) p.firstPair.maxWaitMs = 800;
    if (p.secondPair) p.secondPair.maxWaitMs = 600;
    return { ...make("F' D R2 D' R:700 U R'"), type: "cross-pairs", moves, moveCount: 10, caseState: encodeState(start)!, firstPair: undefined, overhead: 0, ...p, ...over };
  };
  test("done with the second pair, not with the first", () => {
    const afterFirst = applyMoves(applyMoves(start, CROSS), FIRST);
    expect(checks.solvedPairs(view(afterFirst, D)).length).toBe(1);
    expect(doneLocally(def, afterFirst, D)).toBe(false);
    expect(doneLocally(def, applyMoves(afterFirst, SECOND), D)).toBe(true);
  });
  test("each wait runs from the end of what came before, by the same rules", () => {
    const a = two("F' D R2 D' R:700 U R' U:300 U':300 L':500 U' L");
    expect(a.firstPair).toMatchObject({ crossTurns: 5, startTurn: 5, waitMs: 700, slots: ["FR"] });
    expect(a.secondPair).toMatchObject({ firstTurns: 8, startTurn: 10, waitMs: 1100, slots: ["FL"] });
    expect(misses(a, DEFAULT_PASS_MARK)).toEqual(["second"]);
    expect(verdict(a, DEFAULT_PASS_MARK).why).toMatch(/^The \w+-\w+ pair started 1\.1 s after the first, 0\.6 s is the limit\.$/);
    expect(advice(a, DEFAULT_PASS_MARK)).toMatch(/^After your first pair the .* is on top .*\. Watch it while the first pair goes in\.$/);
    expect(whereWasThePair(a, "second")).toMatch(/^When the first pair was done, its corner was on top/);
    const line = pairLine(a, a.firstPair!, 500);
    expect(line.filter((x) => x.label).map((x) => x.label)).toEqual(["0.7 s", "1.1 s"]);
    for (let i = 1; i < line.length; i++) expect(line[i].from).toBe(line[i - 1].to);
  });
  test("passed, in one sentence, and as a block counts it", () => {
    const a = two("F' D R2 D' R:700 U R' L':500 U' L");
    expect(verdict(a, DEFAULT_PASS_MARK)).toEqual({ head: "Passed", why: "The first pair started 0.7 s after the cross, and the second 0.5 s after that.", passed: true });
    expect(keepsMark(a, { maxPauseMs: 500, maxWaitMs: 700, maxSecondWaitMs: 500 })).toBe(true);
    expect(keepsMark(a, { maxPauseMs: 500, maxWaitMs: 700, maxSecondWaitMs: 400 })).toBe(false);
    expect(keepsMark(a, { maxPauseMs: 500, maxWaitMs: 600, maxSecondWaitMs: 500 })).toBe(false);
    expect(crossPart(a)).toMatchObject({ type: "cross", moveCount: 4, secondPair: undefined });
  });
  test("given up on the second pair: the first one's wait counts, the second was not found", () => {
    const gaveUp = { ...two("F' D R2 D' R:600 U R' U:900"), isDNF: true, passed: false, firstPair: undefined, secondPair: undefined, endedAt: 10 };
    const good = Array.from({ length: 7 }, () => ({ ...two("F' D R2 D' R:600 U R' L':500 U' L"), endedAt: 10 }));
    const list = [gaveUp, gaveUp, gaveUp, ...good];
    expect(tighterWait(list, { ms: 1000, since: 0 })).toBe(600);
    expect(tighterWait(list, { ms: 1000, since: 0 }, "second")).toBeNull();
    expect(tighterWait([...list.slice(1), good[0]], { ms: 1000, since: 0 }, "second")).toBe(500);
  });
});

describe("given up", () => {
  const gaveUp = (text: string): TrainerAttempt => ({ ...make("R F' D L R:700 U R'".replace("R F' D L", CROSS)), moves: turns(text), moveCount: text.split(" ").length, overhead: 0, isDNF: true, passed: false, firstPair: undefined });
  test("before the cross was done: a miss, and a cross that was given up", () => {
    const a = gaveUp("F' D");
    expect(misses(a, DEFAULT_PASS_MARK)).toEqual(["gaveUp"]);
    expect(countsAsPass(a, DEFAULT_PASS_MARK)).toBe(false);
    expect(verdict(a, DEFAULT_PASS_MARK)).toEqual({ head: "Not passed", why: "You gave up after 2 moves.", passed: false });
    expect(crossPart(a)).toMatchObject({ type: "cross", isDNF: true });
    expect(crossPart(a).moves.length).toBe(2);
  });
  test("after it: the cross is a whole one, and the pair was not found in time", () => {
    const a = gaveUp("F' D R2 D' U U'");
    expect(crossPart(a)).toMatchObject({ type: "cross", isDNF: false, moveCount: 4 });
    const quick = Array.from({ length: 7 }, () => ({ ...make("F' D R2 D' R:600 U R'"), endedAt: 10 }));
    const three = Array.from({ length: 3 }, () => ({ ...a, endedAt: 10 }));
    expect(tighterWait([...three, ...quick], { ms: 1000, since: 0 })).toBeNull();
    expect(tighterWait([...three.slice(1), ...quick, quick[0]], { ms: 1000, since: 0 })).toBe(600);
  });
});

describe("how long the wait may be", () => {
  const waited = (ms: number, endedAt = 10) => ({ ...make("F' D R2 D' R:700 U R'"), endedAt, firstPair: { ...read("F' D R2 D' R:700 U R'"), waitMs: ms } });
  test("starts from the usual wait in solves, between 0.5 and 2 s; 1 s without solves", () => {
    expect(firstWait([])).toBe(1000);
    expect(firstWait([700, 820, 900, 1400, 640, 830])).toBe(900);
    expect(firstWait([100, 100, 100, 100, 100])).toBe(500);
    expect(firstWait([9000, 9000, 9000, 9000, 9000])).toBe(2000);
  });
  test("gets shorter after eight of ten, never longer, and stops at 0.5 s", () => {
    const now = { ms: 1000, since: 5 };
    const good = [600, 610, 620, 700, 710, 720, 800, 900, 1500, 1600].map((w) => waited(w));
    expect(tighterWait(good, now)).toBe(800);
    expect(tighterWait(good.slice(1), now)).toBeNull();
    expect(tighterWait([950, 960, 970, 980, 990, 950, 960, 970, 980, 990].map((w) => waited(w)), now)).toBe(900);
    expect(tighterWait(Array.from({ length: 10 }, () => waited(1500)), now)).toBeNull();
    expect(tighterWait(Array.from({ length: 10 }, () => waited(200)), now)).toBe(500);
    expect(tighterWait(Array.from({ length: 10 }, () => waited(200)), { ms: 500, since: 0 })).toBeNull();
    expect(tighterWait(good.map((a) => ({ ...a, endedAt: 4 })), now)).toBeNull();
    expect(tighterWait(good.map((a) => ({ ...a, retry: true })), now)).toBeNull();
  });
});

describe("the coach never argues with the verdict", () => {
  const sol = (moves: number, reasons: string[] = []) => ({ moves, reasons, tokens: Array(moves).fill("R"), alg: `sol${moves}` }) as unknown as CoachedSolution;
  const c = (over: Partial<CrossComparison>): CrossComparison => ({ closest: 0, divergedAt: 0, solutionFrom: 0, moves: 9, solved: true, right: false, advice: "Start with R instead of L: 4 moves fewer in all.", ...over });
  const miss = { missed: true, long: true, told: false };
  test("too long, though easy: the shorter way, not 'keep it' nor 'should be easier'", () => {
    const s = coachSays(c({ right: true, advice: "keep it" }), [sol(6), sol(5)], miss);
    expect(s).toMatchObject({ text: null, caption: "5 moves are enough" });
    expect(s.solution!.moves).toBe(5);
  });
  test("too long only for turns taken back: nothing else to learn", () => {
    expect(coachSays(c({ divergedAt: null }), [sol(5)], miss)).toEqual({ text: "The way itself was right. Without the 4 extra moves it takes 5. Say each turn with its direction in your head before you start.", caption: null, solution: null });
  });
  test("too long another way: the coach's sentence and its solution", () => {
    expect(coachSays(c({}), [sol(5)], miss)).toMatchObject({ text: expect.stringContaining("4 moves fewer"), caption: null });
  });
  test("one over where none is allowed, exactly a coached way: the shortest", () => {
    expect(coachSays(c({ divergedAt: null, moves: 6 }), [sol(6), sol(5)], miss)).toMatchObject({ caption: "5 moves are enough", text: null });
  });
  test("only a pause: the way was good, or an easier one", () => {
    const pause = { missed: true, long: false, told: true };
    expect(coachSays(c({ right: true }), [sol(5)], pause)).toMatchObject({ text: "The way itself was good: keep it.", solution: null });
    expect(coachSays(c({}), [sol(5, ["no turn at the back"])], pause)).toMatchObject({ text: null, caption: "An easier way: no turn at the back" });
  });
});
