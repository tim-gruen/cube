/** Following a piece: what counts as the answer, held against the cube itself, in every hold. */

import { describe, expect, test } from "bun:test";
import { type Frame, type State, applyMoves, checks, encodeState, parseAlg, reframe, solvedState, view } from "@wodzik/cubecore/core";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { randomScramble, randomState, seededRandom } from "@wodzik/cubecore/solve";
import type { TrainerAttempt } from "../../types/trainer";
import { BOTTOM_COLOURS, frameForBottom } from "../trainerCatalog";
import { TOKENS, isCrossDone, readCross, turnAll } from "../crossCoach/crossModel";
import { crossPart } from "./firstPair";
import { chooseFollow, easyCross, followRecord, followText, pairCost, placeOf, readFollowing, targetOf } from "./follow";
import { shortScramble } from "./shortScramble";
import { DEFAULT_PASS_MARK, advice, misses, passes, verdict } from "./passMark";

const SLOTS: F2LSlot[] = ["FR", "FL", "BL", "BR"];
const FACE_AT: Record<string, [number, number, number]> = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
/** The quarter turns a cube sends for the letters of someone holding it in `frame`. */
const turnsOf = (alg: string, frame: Frame, from = 0, gap = 170) =>
  alg
    .split(" ")
    .filter(Boolean)
    .flatMap((m) => (m.includes("2") ? [m[0], m[0]] : [m]))
    .map((m) => `${frame.face[m[0] as "F"]}${m.slice(1)}`)
    .map((move, i) => ({ move, timestamp: from + i * gap }));
const after = (s: State, moves: readonly { move: string }[]) => moves.reduce((x, m) => applyMoves(x, m.move), s);

describe("the answer", () => {
  const random = seededRandom(5);
  test("turning the top until it is there and then a side is right, one turn off is wrong, for every colour below", () => {
    for (const [face] of BOTTOM_COLOURS) {
      const frame = frameForBottom(face);
      for (let i = 0; i < 12; i++) {
        const caseState = randomScramble({ random, frame }).state;
        const way = easyCross(readCross(reframe(caseState, frame))!).map((m) => TOKENS[m]).join(" ");
        const cross = turnsOf(way, frame);
        const done = after(caseState, cross);
        expect(checks.crossSolved(view(done, frame))).toBe(true);
        for (const slot of SLOTS)
          for (const asked of ["corner", "edge"] as const) {
            const f = { slot, asked };
            const place = placeOf(done, frame, f);
            const end = cross.at(-1)!.timestamp + 2000;
            const answers = ["", "U", "U U", "U'"].map((u) => {
              const top = turnsOf(u, frame, end);
              const at = after(done, top);
              const said = readFollowing([...cross, ...top, ...turnsOf("R", frame, end + 1000)], caseState, frame, f).answer!;
              // Right exactly when the piece now is at its own place on top.
              expect(said.right).toBe(place[0] === "U" && placeOf(at, frame, f) === targetOf(f));
              return said.right;
            });
            const low = readFollowing([...cross, ...turnsOf("D", frame, end)], caseState, frame, f).answer!;
            expect(low.right).toBe(place[0] !== "U");
            // Exactly one of the five answers is the right one.
            expect([...answers, low.right].filter(Boolean)).toHaveLength(1);
          }
      }
    }
  }, 60_000);

  test("nothing is asked before the cross is done, and turning the top is no answer yet", () => {
    const frame = frameForBottom("U");
    const caseState = after(solvedState(), turnsOf("F R", frame));
    const f = { slot: "FR" as const, asked: "corner" as const };
    const moves = turnsOf("R' F' U U", frame);
    expect(readFollowing(moves.slice(0, 1), caseState, frame, f)).toEqual({ crossTurns: null, answer: null });
    expect(readFollowing(moves, caseState, frame, f)).toMatchObject({ crossTurns: 2, answer: null });
  });

  test("four turns of the bottom are giving up; fewer are the answer, once no more of them come", () => {
    const frame = frameForBottom("U");
    const caseState = after(solvedState(), turnsOf("F R", frame));
    const f = { slot: "FR" as const, asked: "corner" as const };
    // Solved again: the corner is in its slot, so "not on top" would be right.
    const cross = turnsOf("R' F'", frame);
    const read = (alg: string, gap = 170) => readFollowing([...cross, ...turnsOf(alg, frame, 3000, gap)], caseState, frame, f).answer;
    for (const n of [1, 2, 3]) expect(read(Array(n).fill("D").join(" "))).toMatchObject({ turns: 3, right: true, open: true });
    for (const gap of [170, 900]) for (const m of ["D", "D'"]) expect(read(Array(4).fill(m).join(" "), gap)).toBeNull();
    expect(read("U D D D D")).toBeNull();
    expect(read("D D D D R")).toBeNull();
    // Another turn, another direction or a pause ends it.
    for (const alg of ["D R", "D D'", "D D D U"]) expect(read(alg)!.open).toBeUndefined();
    expect(read("D D D D", 1000)).toMatchObject({ right: true });
    // Any other side is an answer at once.
    expect(read("R")!.open).toBeUndefined();
  });

  test("a last turn that goes too far and is put back is no answer; the same turn later is one", () => {
    const frame = frameForBottom("U");
    const caseState = after(solvedState(), turnsOf("F R", frame));
    const f = { slot: "FR" as const, asked: "corner" as const };
    const slip = turnsOf("R' F' F' F", frame);
    expect(readFollowing(slip, caseState, frame, f)).toMatchObject({ crossTurns: 4, answer: null });
    const slow = slip.map((m, i) => ({ ...m, timestamp: m.timestamp + (i > 1 ? 2000 : 0) }));
    expect(readFollowing(slow, caseState, frame, f).answer).toMatchObject({ turns: 3 });
  });

  test("a fast answer with the face of the last cross turn is one: by its time, or by the turn after it", () => {
    const frame = frameForBottom("U");
    const caseState = after(solvedState(), turnsOf("F R", frame));
    const f = { slot: "FR" as const, asked: "corner" as const };
    const at = (gap: number, more = "") => {
      const cross = turnsOf("R' F'", frame);
      return readFollowing([...cross, ...turnsOf(`F' ${more}`, frame, cross[1].timestamp + gap)], caseState, frame, f).answer?.turns ?? null;
    };
    expect(at(300)).toBe(3);
    expect(at(170)).toBeNull();
    expect(at(170, "R")).toBe(3);
  });
  test("the words name the place by its colours", () => {
    const frame = frameForBottom("U");
    // The corner of the front right slot taken up to the top by R, as held.
    const state = after(solvedState(), turnsOf("R", frame));
    const f = { slot: "FR" as const, asked: "corner" as const };
    const place = placeOf(state, frame, f);
    expect(place[0]).toBe("U");
    const names = [...place.slice(1)].map((s) => frame.face[s as "F"]).map((x) => BOTTOM_COLOURS.find(([c]) => c === x)![1].toLowerCase());
    const text = followText({ follow: { ...f, right: false, place, said: "low" } }, frame);
    expect(text).toContain(`was on top between ${names[0]} and ${names[1]}. You said not on top.`);
    expect(text).toMatch(/^The white-\w+-\w+ corner/);
  });

  test("places come from where the stickers are", () => {
    // Follow a corner through single turns by its facelets: the place's three sides all touch the corner that carries its colours.
    for (const m of TOKENS) {
      const s = applyMoves(solvedState(), m);
      const place = placeOf(s, frameForBottom("D"), { slot: "FR", asked: "corner" });
      const sides = place.length === 2 ? `D${place}` : place;
      const at = [...sides].reduce((p, x) => p.map((v, i) => v + FACE_AT[x][i]), [0, 0, 0]);
      // Turned back, the same corner is at home: only then is the place the right one.
      const back = applyMoves(s, parseAlg(m).map((x) => ({ ...x, amount: (x.amount === 2 ? 2 : -x.amount) as 1 })));
      expect(placeOf(back, frameForBottom("D"), { slot: "FR", asked: "corner" })).toBe("FR");
      expect(at.every((v) => Math.abs(v) === 1)).toBe(true);
      const moved = !["R", "F", "D"].includes(m[0]);
      expect(sides === "DFR").toBe(moved);
    }
  });
});

describe("the attempt", () => {
  const frame = frameForBottom("U");
  const caseState = after(solvedState(), turnsOf("F R", frame));
  const make = (answer: string, over: Partial<TrainerAttempt> = {}): TrainerAttempt => {
    const moves = [...turnsOf("R' F'", frame), ...turnsOf(answer, frame, 3000)].map((m) => ({ ...m, relativeMs: m.timestamp, phase: "active" as const }));
    const follow = followRecord(moves, caseState, frame, { slot: "FR", asked: "corner" });
    return { id: "f", endedAt: 1, type: "cross-corner", face: "U", frameId: frame.id, targetLength: 2, scramble: "", timeMs: 170, moves, moveCount: 2, optimalLength: 2, overhead: 0, longestPauseMs: 0, isDNF: false, trainMode: "plan", caseState: encodeState(caseState)!, follow, ...over };
  };
  test("only the answer counts, not how slowly the cross went", () => {
    // Solved again after R' F': the corner is in its slot, not on top.
    const right = make("D", { longestPauseMs: 4000, overhead: 5, planMs: 90_000 });
    expect([passes(right, DEFAULT_PASS_MARK), verdict(right, DEFAULT_PASS_MARK).head]).toEqual([true, "Right"]);
    const wrong = make("U R", { passed: false });
    expect(misses(wrong, DEFAULT_PASS_MARK)).toEqual(["place"]);
    expect(verdict(wrong, DEFAULT_PASS_MARK)).toMatchObject({ head: "Not there", passed: false });
    expect(advice(wrong, DEFAULT_PASS_MARK)).toMatch(/corner/);
  });
  test("given up, or looked at a solution: no pass", () => {
    const f = followRecord(turnsOf("R'", frame), caseState, frame, { slot: "FR", asked: "corner" });
    expect(f).toEqual({ slot: "FR", asked: "corner", right: false });
    expect(passes(make("D", { hintUsed: true }), DEFAULT_PASS_MARK)).toBe(false);
  });
  test("given up at the question: it says where the piece was, and the cross counts as done", () => {
    const moves = turnsOf("R' F'", frame);
    const follow = followRecord(moves, caseState, frame, { slot: "FR", asked: "corner" }, true);
    expect(follow).toMatchObject({ right: false, place: "FR", crossTurns: 2, crossMoves: 2 });
    expect(follow.said).toBeUndefined();
    const a = make("D", { follow, isDNF: true, passed: false });
    expect(verdict(a, DEFAULT_PASS_MARK)).toMatchObject({ head: "Not passed", passed: false });
    expect(verdict(a, DEFAULT_PASS_MARK).why).toMatch(/^You gave up\. The white-\w+-\w+ corner was in the \w+-\w+ slot\.$/);
    expect(advice(a, DEFAULT_PASS_MARK)).toMatch(/corner/);
    expect(crossPart(a).isDNF).toBe(false);
  });
  test("for the solver and the coach it is the cross alone", () => {
    const c = crossPart(make("U U R"));
    expect([c.type, c.slot, c.moves.length, c.follow]).toEqual(["cross", "FR corner", 2, undefined]);
  });
});

describe("which piece", () => {
  test("a shortest cross, and to begin with a corner it leaves on top having moved it once at most when there is one", () => {
    const random = seededRandom(9);
    const frame = frameForBottom("U");
    let easy = 0;
    const N = 400;
    for (let i = 0; i < N; i++) {
      const { state } = shortScramble(randomState({ random }), frame, 3, { pairs: 1, random });
      const start = readCross(reframe(state, frame))!;
      const way = easyCross(start);
      expect(isCrossDone(turnAll(start, way))).toBe(true);
      const { slot } = chooseFollow(state, frame, { edge: false, near: true, random });
      const states = [reframe(state, frame)];
      for (const m of way) states.push(applyMoves(states.at(-1)!, TOKENS[m]));
      const D0 = frameForBottom("D");
      const places = states.map((s) => placeOf(s, D0, { slot, asked: "corner" }));
      if (places.at(-1)![0] === "U" && places.filter((p, k) => k && p !== places[k - 1]).length <= 1) easy++;
    }
    // 0.82; the library's randomScramble gives up after 5 s, so a very busy machine draws other cubes
    expect(easy / N).toBeGreaterThan(0.6);
  }, 60_000);
  test("later the one that leads to the easiest pair; not the same slot twice when another is as good", () => {
    const D0 = frameForBottom("D");
    // Cross done but for one turn; the pair of the front right slot is joined and one insert away.
    const state = applyMoves(solvedState(), "R U' R' D'");
    expect(chooseFollow(state, D0, { edge: false, near: false, random: () => 0.5 }).slot).not.toBe("FR"); // the solved ones cost nothing
    expect(chooseFollow(solvedState(), D0, { edge: false, near: false, last: "FR", random: () => 0.5 }).slot).not.toBe("FR");
    const asked = new Set([0.1, 0.9].map((x) => chooseFollow(state, D0, { edge: true, near: false, random: () => x }).asked));
    expect([...asked].sort()).toEqual(["corner", "edge"]);
  });
  test("every place of a pair has a way and a cost; a solved one costs nothing", () => {
    SLOTS.forEach((slot, i) => {
      expect(pairCost(slot, { corner: (4 + i) * 3, edge: (8 + i) * 2 })).toBe(0);
      const costs: number[] = [];
      for (let corner = 0; corner < 24; corner++) for (let e = 0; e < 24; e++) if (e < 8 || e >= 16) costs.push(pairCost(slot, { corner, edge: e }));
      expect(costs.filter((c) => c === 0)).toHaveLength(1);
      expect(Math.max(...costs)).toBeLessThan(20);
    });
  });
});
