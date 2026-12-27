import { describe, expect, test } from "bun:test";
import { applyMoves, formatAlg, frameFor, invert, parseAlg, solvedState, transformMoves } from "@wodzik/cubecore/core";
import type { CoachRow } from "../coach/types";
import { type TryInput, hiddenPieces, judge, turnsOf } from "./judge";
import { MAX_PACE, MIN_PACE, beatMs, nextPace, usualOf } from "./pace";
import { filledAt, unitsOf, viewsOf } from "./turns";
import { fact, headline, lineParts } from "./words";

const FRAME = frameFor("U", "F");
/** Four pairs, as held (yellow up): front right, front left, back right, back left. */
const PAIRS = ["U R U' R'", "U' L' U2 L", "U2 R' U' R", "U L U' L'"];
const physical = (alg: string) => formatAlg(transformMoves(parseAlg(alg), FRAME)).split(" ");
const START = applyMoves(solvedState(), invert(parseAlg(PAIRS.flatMap(physical).join(" "))));

interface Play {
  pace?: number;
  /** ms between turns; default: on the beat. */
  every?: number;
  /** Extra ms before the turn with this index (all turns, from 0). */
  waits?: Record<number, number>;
  /** A half turn as two quarters this far apart. */
  half?: number;
  pairs?: string[];
}
function play({ pace = 120, every = beatMs(pace), waits = {}, half = 150, pairs = PAIRS }: Play = {}, over: Partial<TryInput> = {}): TryInput {
  const moves: { move: string; relativeMs: number }[] = [];
  let t = 0;
  pairs.flatMap(physical).forEach((m, i) => {
    if (i > 0) t += every;
    t += waits[i] ?? 0;
    if (m.endsWith("2")) {
      moves.push({ move: m[0], relativeMs: t }, { move: m[0], relativeMs: t + half });
      t += half;
    } else moves.push({ move: m, relativeMs: t });
  });
  return { start: START, frame: FRAME, moves, pace, usualTurns: 16, ...over };
}

describe("the judge", () => {
  test("on the beat: passed, four pairs in order, half turns are one turn", () => {
    const v = judge(play());
    expect(v).toMatchObject({ passed: true, why: null, turns: 16, inside: [] });
    expect(v.pairs.map((p) => p.slots)).toEqual([["FR"], ["FL"], ["BR"], ["BL"]]);
    expect(v.gaps.map((g) => [g.pair, g.stop])).toEqual([[2, false], [3, false], [4, false]]);
    expect(headline(v)).toBe("Passed");
    expect(fact(v)).toBe(`16 turns, about ${v.needed} needed.`);
  });
  test("a stop between pairs fails it, whatever the speed around it", () => {
    for (const every of [500, 250]) {
      const v = judge(play({ every, waits: { 8: 1200 } }));
      expect(v).toMatchObject({ passed: false, why: "stop", worst: { pair: 3, stop: true } });
      expect(v.worst!.waitMs).toBe(1200 + every - 500);
    }
    // fast enough to be well inside the time: still a stop
    expect(judge(play({ every: 200, waits: { 8: 1200 } })).timeMs).toBeLessThan(judge(play()).timeMs);
    expect(fact(judge(play({ waits: { 8: 1200 } })))).toBe("You stopped 1.2\u00a0s before blue-orange. Both its pieces were on top.");
  });
  test("slow and even: no stop, and not passed", () => {
    const v = judge(play({ every: 720 }));
    expect(v.gaps.some((g) => g.stop)).toBe(false);
    expect(v).toMatchObject({ passed: false, why: "slow" });
    // slower still: every gap misses the beat
    expect(judge(play({ every: 1000 })).passed).toBe(false);
  });
  test("a slow half turn is no stop", () => {
    expect(turnsOf(play({ half: 450 }).moves, 500)).toHaveLength(16);
    expect(judge(play({ half: 450, every: 400 })).passed).toBe(true);
    // two quarters with a missed beat between them are two turns
    expect(turnsOf([{ move: "U", relativeMs: 0 }, { move: "U", relativeMs: 900 }], 500)).toHaveLength(2);
  });
  test("turning the whole cube is no stop, waiting around it is", () => {
    const turned = (ms: number, waits: number) => judge(play({ waits: { 4: waits } }, { rotations: [{ fromMs: 1550, toMs: 1550 + ms }] }));
    expect(turned(500, 600)).toMatchObject({ passed: true });
    expect(judge(play({ waits: { 4: 600 } })).passed).toBe(false);
    const v = turned(500, 1500);
    expect(v).toMatchObject({ passed: false, worst: { pair: 2, waitMs: 1000, rotationMs: 500 } });
    // a grip that settles seconds later does not excuse the whole gap
    expect(turned(2500, 2500).passed).toBe(false);
  });
  test("a stop after a U turn made while looking belongs to the pair after it", () => {
    expect(judge(play({ waits: { 9: 1000 } }))).toMatchObject({ why: "stop", worst: { pair: 3 } });
    // after its first side turn it is inside the pair: costs time, no stop
    expect(judge(play({ waits: { 11: 1000 } }))).toMatchObject({ passed: true, inside: [{ waitMs: 1000 }] });
  });
  test("turning on without seeing the next pair is the same as stopping", () => {
    const at = (k: number, extra: string) => judge(play({ pairs: PAIRS.map((p, i) => (i === k ? `${extra} ${p}` : p)) }));
    const fiddle = at(2, "U U'");
    expect(fiddle).toMatchObject({ passed: false, why: "lost", lost: [{ kind: "to-and-fro", pair: 3, turns: 2, before: true }] });
    expect(fact(fiddle)).toBe("You turned the top back and forth before the third pair.");
    expect(lineParts(fiddle, ["a", "b"]).filter((p) => p.label).map((p) => p.label)).toEqual(["2 turns for nothing"]);
    const back = at(1, "L' U L L' U' L");
    expect(back).toMatchObject({ passed: false, why: "lost", lost: [{ kind: "undone", pair: 2 }] });
    // the same turned by mistake and taken back at once is a slip
    const slip = play({ pairs: [PAIRS[0], PAIRS[1], `U U' ${PAIRS[2]}`, PAIRS[3]] });
    slip.moves = slip.moves.map((m, i) => (i < 10 ? m : { ...m, relativeMs: m.relativeMs - 300 }));
    expect(judge(slip).lost).toEqual([]);
  });
  test("it names the slot when the cube says how it was held", () => {
    const v = judge(play({ pairs: [PAIRS[0], PAIRS[1], PAIRS[2], `U U' ${PAIRS[3]}`] }, { gripAt: () => FRAME }));
    expect(fact(v)).toBe("You turned the top back and forth before the back left pair.");
  });
  test("more turns than the F2L usually takes cost time", () => {
    expect(judge(play({}, { usualTurns: 4 }))).toMatchObject({ passed: false, why: "turns" });
  });
  test("a pair that was in from the start is not one of the four", () => {
    const start = applyMoves(START, physical(PAIRS[0]).join(" "));
    const v = judge(play({ pairs: PAIRS.slice(1) }, { start }));
    expect(v.gaps.map((g) => g.pair)).toEqual([2, 3]);
    expect(v.passed).toBe(true);
  });
  test("pieces out of sight, in the grip the gyroscope saw", () => {
    const grip = FRAME;
    expect(judge(play({ waits: { 8: 1200 } }, { gripAt: () => null })).worst!.hidden).toBeNull();
    // solved: the back left pair is out of sight, the others show a side
    expect((["FR", "FL", "BR", "BL"] as const).map((s) => hiddenPieces(solvedState(), s, FRAME, grip))).toEqual([null, null, null, "both"]);
    // held with the back left slot in front, it is the opposite one
    expect(hiddenPieces(solvedState(), "BL", FRAME, frameFor("U", "B"))).toBeNull();
    expect(hiddenPieces(solvedState(), "FR", FRAME, frameFor("U", "B"))).toBe("both");
  });
  test("the line: solid but for the stops, the worst with its pair", () => {
    const v = judge(play({ waits: { 8: 1200, 12: 700 } }));
    const parts = lineParts(v, ["a", "b"]);
    const empty = parts.filter((p) => !p.colour);
    expect(empty.map((p) => p.label)).toEqual(["1.2 before the third", undefined]);
    parts.slice(1).forEach((p, i) => expect(p.from).toBe(parts[i].to));
    expect(parts.at(-1)!.to).toBe(v.timeMs);
    expect(lineParts(judge(play()), ["a", "b"]).every((p) => p.colour)).toBe(true);
  });
});

describe("the pace", () => {
  test("two passed in a row: up; one missed: down; within its bounds", () => {
    let s = nextPace({ pace: 140, streak: 0 }, true);
    expect(s).toEqual({ pace: 140, streak: 1 });
    s = nextPace(s, true);
    expect(s).toEqual({ pace: 150, streak: 0 });
    expect(nextPace({ pace: 150, streak: 1 }, false)).toEqual({ pace: 140, streak: 0 });
    expect(nextPace({ pace: MIN_PACE, streak: 0 }, false).pace).toBe(MIN_PACE);
    expect(nextPace({ pace: MAX_PACE, streak: 1 }, true).pace).toBe(MAX_PACE);
  });
  test("begins at 60 % of the solver's own", () => {
    const row = { pairs: Array.from({ length: 4 }, () => ({ moves: 8, ok: true })), parts: { f2l_wait: 2200, f2l_turn: 6000 } } as unknown as CoachRow;
    expect(usualOf(Array(10).fill(row))).toEqual({ turns: 32, start: 140, solves: 10 });
    expect(usualOf([row])).toMatchObject({ solves: 0 });
  });
});

test("a pair done by R U2 R2 U' R2 U' R' beside a finished one is one pair, to its last turn", () => {
  // the first quarter of the second R2: the back pair seems to be in and the front one is out
  const v = play({ pairs: ["U R U' R'", "U R U2 R2 U' R2 U' R'"] });
  const start = applyMoves(solvedState(), invert(parseAlg(["U R U' R'", "U R U2 R2 U' R2 U' R'"].flatMap(physical).join(" "))));
  const views = viewsOf(start, FRAME, v.moves);
  const turns = turnsOf(v.moves, 500, new Set(filledAt(views, (i) => v.moves[i - 1]?.move === v.moves[i]?.move).values()));
  const units = unitsOf(views, turns);
  expect(units.at(-1)).toMatchObject({ slots: ["BR"], last: turns.length - 1 });
  expect(units.filter((u) => u.slots.includes("FR"))).toHaveLength(1);
  expect(turns).toHaveLength(12);
});
