import { describe, expect, test } from "bun:test";
import { applyMoves, formatMove, parseAlg, solvedState, statesEqual, toCubies, unreframe, view } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import { randomScramble, seededRandom, stageSolver } from "@wodzik/cubecore/solve";
import type { TrainerAttempt } from "../../types/trainer";
import { heldAlg } from "../frameView";
import { BOTTOM_COLOURS, frameForBottom, trainerById } from "../trainerCatalog";
import { forBlock } from "./block";
import { passesThrough, unchecked } from "./doneWatch";
import { lineParts, longestPause, moveSpans, timing } from "./execution";
import { gripMatters, holdFrame, holdText, regrip } from "./grip";
import { LENGTHS, pickMixedLevel } from "./mixed";
import { DEFAULT_PASS_MARK, advice, countsAsPass, misses, passes, rushed, verdict } from "./passMark";
import { planClock } from "./planning";
import { stepChange, stepIndex, stepResults, stepText, stepsFor } from "./progression";
import { aroundGesture, createRetryGesture } from "./retryGesture";
import { DEFAULT_SETTINGS, autoState, currentLevel, difficultyOf, drawLevel, pairWait, secondWait, planLimit, readSettings, trainModeOf } from "./settings";
import { suggest } from "./suggestion";
import { trend } from "./trends";

const at = (moves: string, times: number[]) => moves.split(" ").map((move, i) => ({ move, timestamp: times[i], relativeMs: times[i] - times[0], phase: "active" as const }));

const attempt = (over: Partial<TrainerAttempt> = {}): TrainerAttempt => ({
  id: "a", endedAt: 1000, type: "cross", face: "U", targetLength: 5, scramble: "", timeMs: 1000,
  moves: at("R U F", [0, 200, 400]), moveCount: 5, optimalLength: 5, overhead: 0, isDNF: false,
  trainMode: "plan", longestPauseMs: 200, ...over,
});

test("a state the cube reports is on the way of the turns seen, or a turn was lost", () => {
  const log = at("R U F", [0, 100, 200]);
  const from = applyMoves(solvedState(), "L D");
  for (const seen of ["", "R", "R U", "R U F"]) expect(passesThrough(from, log, applyMoves(from, seen))).toBe(true);
  expect(passesThrough(from, log, applyMoves(from, "R F"))).toBe(false);
  expect(passesThrough(from, log, applyMoves(from, "R U F U"))).toBe(false);
});

describe("grip: letters, picture and words from one hold", () => {
  const white = frameForBottom("U");
  test("white cross: yellow on top, and no regrip by default", () => {
    expect(holdText(holdFrame("scramble", "solve", white))).toBe("Yellow on top, green in front");
    expect(regrip(holdFrame("scramble", "solve", white), holdFrame("solve", "solve", white))).toBe("");
  });
  test("the standard grip is white top, green front, and says how to turn over", () => {
    expect(holdText(holdFrame("scramble", "standard", white))).toBe("White on top, green in front");
    expect(regrip(holdFrame("scramble", "standard", white), white)).toBe("z2");
  });
  test("for every bottom colour, the regrip leads from one hold to the other, and letters mean the same turns", () => {
    for (const [face] of BOTTOM_COLOURS) {
      const solve = frameForBottom(face);
      const from = holdFrame("scramble", "standard", solve);
      const turned = applyMoves(solvedState(), regrip(from, solve) || "U U'");
      expect(statesEqual(turned, view(solvedState(), solve))).toBe(true);
      expect(gripMatters(solve)).toBe(face !== "D");
      expect(solve.face.D).toBe(face);
      // The scramble as lettered, done in that hold, reaches the same cube.
      const physical = parseAlg("R U2 F' L D B2");
      const lettered = applyMoves(solvedState(), heldAlg(physical, solve));
      expect(statesEqual(unreframe(lettered, solve), applyMoves(solvedState(), physical))).toBe(true);
    }
  });
});

describe("execution", () => {
  test("the longest wait, and the written move it came before", () => {
    const moves = at("R R U F'", [0, 100, 300, 1150]);
    expect(longestPause(moves)).toEqual({ ms: 850, raw: 3, beforeMove: 3, inside: false });
    expect(timing(moves, -5000)).toEqual({ planMs: 5000, execMs: 1150, longestPauseMs: 850 });
  });
  test("a wait between the two halves of a half turn", () => {
    expect(longestPause(at("U R R", [0, 200, 900]))).toMatchObject({ beforeMove: 2, inside: true });
  });
  test("half turns of opposite sides at once are two written moves, and the wait after them comes before the third", () => {
    const moves = at("R L R L U", [0, 20, 200, 220, 1000]);
    expect(moveSpans(moves)).toEqual([{ first: 0, last: 2 }, { first: 1, last: 3 }]
      .concat({ first: 4, last: 4 }));
    expect(longestPause(moves)).toMatchObject({ beforeMove: 3, inside: false });
  });
  test("full turns are not written moves; one turn has no wait", () => {
    expect(moveSpans(at("U U U U R", [0, 1, 2, 3, 4]))).toEqual([{ first: 4, last: 4 }]);
    expect(longestPause(at("U", [0]))).toBeNull();
    expect(timing(at("U", [10]), null)).toEqual({ execMs: 0, longestPauseMs: 0 });
  });
  test("the line: flow is one block, a wait is a gap, only the longest is labelled", () => {
    const parts = lineParts(at("R U F D L", [0, 150, 900, 1050, 1450]), 500);
    expect(parts.map((p) => p.turning)).toEqual([true, false, true, false, true]);
    expect(parts.filter((p) => p.label).map((p) => p.label)).toEqual(["0.8 s"]);
    for (let i = 1; i < parts.length; i++) expect(parts[i].from).toBe(parts[i - 1].to);
    expect(lineParts(at("R U", [0, 400]), 500).some((p) => p.label)).toBe(false);
  });
});

describe("pass mark", () => {
  test("given up is a miss for the steps, however few moves it had", () => {
    const list = Array.from({ length: 6 }, (_, i) => attempt({ isDNF: true, passed: false, overhead: 0, difficulty: "auto", endedAt: 10 + i }));
    const results = stepResults(list, { type: "cross", variant: "", virtual: false, trainMode: "plan" }, { length: 5, limit: 0, since: 0 }, DEFAULT_PASS_MARK);
    expect(results).toEqual(Array(6).fill(false));
    expect(stepChange(results)).toBe(-1);
  });
  test("one move over without a pause passes; two, a pause, a look or a late start does not", () => {
    expect(passes(attempt({ overhead: 1 }), DEFAULT_PASS_MARK)).toBe(true);
    expect(passes(attempt({ longestPauseMs: 500 }), DEFAULT_PASS_MARK)).toBe(true);
    expect(misses(attempt({ overhead: 3, longestPauseMs: 501, hintUsed: true }), DEFAULT_PASS_MARK)).toEqual(["hint", "pause", "moves"]);
    expect(misses(attempt({ planMs: 15400, planSeconds: 15 }), DEFAULT_PASS_MARK)).toEqual([]);
    expect(misses(attempt({ planMs: 17000, planSeconds: 15 }), DEFAULT_PASS_MARK)).toEqual(["late"]);
    expect(misses(attempt({ planMs: 90000 }), DEFAULT_PASS_MARK)).toEqual([]);
  });
  test("the verdict says what happened in one sentence", () => {
    const stop = { moves: at("R U F", [0, 200, 1050]), longestPauseMs: 850 };
    expect(verdict(attempt({ overhead: 1, passed: true }), DEFAULT_PASS_MARK)).toEqual({ head: "Passed", why: "No stop, 1 turn longer than needed.", passed: true });
    expect(verdict(attempt({ trainMode: "free", passed: undefined, isDNF: true, moveCount: 3 }), DEFAULT_PASS_MARK)).toMatchObject({ head: "Not passed", passed: false });
    expect(verdict(attempt({ passed: false, ...stop }), DEFAULT_PASS_MARK).why).toBe("You stopped for 0.8 s at turn 3.");
    expect(advice(attempt({ passed: false, ...stop }), DEFAULT_PASS_MARK)).toBe("Your turns again. Does it stop there once more?");
    expect(advice(attempt({ passed: false, isDNF: true }), DEFAULT_PASS_MARK)).toMatch(/to the last turn/);
    expect(verdict(attempt({ passed: false, overhead: 4 }), DEFAULT_PASS_MARK).why).toBe("It was 4 turns longer than needed.");
    expect(verdict(attempt({ passed: false, overhead: 4, planMs: 17000, planSeconds: 15, ...stop }), DEFAULT_PASS_MARK).why).toBe("You stopped for 0.8 s at turn 3.");
  });
  test("planned too briefly: said after the third stop with a short look, and only then", () => {
    const stop = (planMs: number, endedAt: number, over: Partial<TrainerAttempt> = {}) => attempt({ endedAt, planMs, passed: false, moves: at("R U F", [0, 200, 1050]), longestPauseMs: 850, ...over });
    const list = [stop(1400, 1), stop(2000, 2), attempt({ endedAt: 3, planMs: 1000, passed: true }), stop(1400, 4)];
    expect(list.map((a, i) => rushed(a, list.slice(0, i + 1), DEFAULT_PASS_MARK))).toEqual([false, false, false, true]);
    expect(advice(list[3], DEFAULT_PASS_MARK, true)).toBe("You looked for 1.4 s. Take 10 s. Do not turn before you can say the last turn.");
    // A long look that still stops is another matter, and a repeat may be planned quickly.
    expect(rushed(stop(9000, 5), [...list, stop(9000, 5)], DEFAULT_PASS_MARK)).toBe(false);
    expect(rushed(stop(1400, 5, { retry: true }), list, DEFAULT_PASS_MARK)).toBe(false);
  });
  test("a verdict given stands when the mark changes later", () => {
    expect(verdict(attempt({ passed: true, overhead: 2 }), { maxOver: 0, maxPauseMs: 300 }).passed).toBe(true);
  });
  test("free: no verdict, and only moves count for the level", () => {
    const a = attempt({ trainMode: "free", longestPauseMs: 3000, overhead: 1 });
    expect(verdict(a, DEFAULT_PASS_MARK).passed).toBeNull();
    expect(countsAsPass(a, DEFAULT_PASS_MARK)).toBe(true);
  });
});

describe("mixed", () => {
  test("the cross weights are the real ones (all 190 080 positions, breadth first)", () => {
    // Four edges as 0..23 each (position x 2 + flip), moved by the eighteen turns.
    const step = (["U", "R", "F", "D", "L", "B"] as const).flatMap((f) => [f, `${f}2`, `${f}'`].map((m) => edgeMove(m)));
    const seen = new Uint8Array(24 ** 4);
    let frontier = [((8 * 24 + 10) * 24 + 12) * 24 + 14]; // DR, DF, DL, DB at home
    seen[frontier[0]] = 1;
    let total = 1;
    const counts: Record<number, number> = {};
    for (let depth = 1; frontier.length; depth++) {
      const next: number[] = [];
      for (const k of frontier) {
        const [a, b, c, d] = [Math.floor(k / 13824), Math.floor(k / 576) % 24, Math.floor(k / 24) % 24, k % 24];
        for (const m of step) {
          const n = ((m[a] * 24 + m[b]) * 24 + m[c]) * 24 + m[d];
          if (!seen[n]) {
            seen[n] = 1;
            next.push(n);
          }
        }
      }
      if (next.length) counts[depth] = next.length;
      total += next.length;
      frontier = next;
    }
    expect(total).toBe(190080);
    expect(counts).toEqual({ ...LENGTHS.cross });
  }, 60_000);
  test("draws in those proportions", () => {
    const random = seededRandom(7);
    const n = 20000;
    const drawn = Array.from({ length: n }, () => pickMixedLevel("cross", random)!);
    expect(drawn.filter((l) => l === 6).length / n).toBeCloseTo(97254 / 190080, 1);
    expect(drawn.reduce((a, b) => a + b, 0) / n).toBeCloseTo(5.81, 1);
    expect(pickMixedLevel("cross", () => 0)).toBe(1);
    expect(pickMixedLevel("cross", () => 0.9999999)).toBe(8);
    expect(pickMixedLevel("oll")).toBeNull();
  });
});

describe("progression", () => {
  const r = (s: string) => [...s].map((c) => c === "+");
  const levels = { min: 1, max: 8 };
  test("up on seven passes, back on six misses, otherwise it stays", () => {
    expect(["+++++++", "+-+++-++-+", "-+--+---", "+--++--+++", ""].map((x) => stepChange(r(x)))).toEqual([1, 1, -1, 0, 0]);
  });
  test("not back right after a pass, whatever was missed long ago on a step that had none below it", () => {
    expect(stepChange(r("-------+"))).toBe(0);
    expect(stepChange(r("------+-"))).toBe(-1);
  });
  test("longer crosses first, then mixed, and only then a time limit", () => {
    const steps = stepsFor("cross", levels, "plan");
    expect(steps.map((s) => stepText(s, true))).toEqual([
      "3 turns, no time limit", "4 turns, no time limit", "5 turns, no time limit", "6 turns, no time limit", "7 turns, no time limit",
      "mixed, no time limit", "mixed, 15 s to plan", "mixed, 10 s to plan", "mixed, 8 s to plan",
    ]);
    expect(stepsFor("cross", levels, "free").at(-1)).toEqual({ length: null, limit: 0 });
    expect(stepsFor("fb", { min: 3, max: 8 }, "free").map((s) => s.length)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(stepIndex(steps, { length: 1, limit: 0 })).toBe(0);
    // Longer than all of them: the mixed ones.
    expect(stepIndex(steps, { length: 8, limit: 0 })).toBe(5);
    expect(stepIndex(stepsFor("cross", levels, "free"), { length: null, limit: 8 })).toBe(5);
    // Whoever was at the mixed ones before there was a step for 7 stays there.
    expect(stepIndex(steps, { length: null, limit: 0 })).toBe(5);
    expect(stepsFor("cross-pair", levels, "plan").map((s) => [s.length, s.limit])).toEqual([[3, 0], [4, 0], [5, 0], [6, 0], [null, 0], [null, 30], [null, 20], [null, 15]]);
  });
  test("counts this step, mode and slot since the last change; repeats don't count", () => {
    const scope = { type: "cross" as const, variant: "", virtual: false, trainMode: "plan" as const };
    const auto = { difficulty: "auto" as const };
    const list = [
      attempt({ endedAt: 5, ...auto }),
      attempt({ endedAt: 20, passed: true, ...auto }),
      attempt({ endedAt: 21, passed: false, ...auto }),
      attempt({ endedAt: 22, passed: true, retry: true, ...auto }),
      attempt({ endedAt: 23, passed: true, targetLength: 6, ...auto }),
      attempt({ endedAt: 24, trainMode: undefined, ...auto }),
      attempt({ endedAt: 25, virtual: true, ...auto }),
      attempt({ endedAt: 26, passed: true, difficulty: "mixed" }),
    ];
    expect(stepResults(list, scope, { length: 5, limit: 0, since: 10 }, DEFAULT_PASS_MARK)).toEqual([true, false]);
    expect(stepResults(list, scope, { length: null, limit: 0, since: 10 }, DEFAULT_PASS_MARK)).toEqual([true, false, true]);
  });
});

describe("planning clock", () => {
  test("counts down, then on past zero; without a limit it counts up", () => {
    expect(planClock(0, 15)).toEqual({ seconds: 15, state: "left", hurry: false });
    expect(planClock(12100, 15)).toEqual({ seconds: 3, state: "left", hurry: true });
    expect(planClock(17500, 15)).toEqual({ seconds: 2, state: "over", hurry: true });
    expect(planClock(17500, 0)).toEqual({ seconds: 17, state: "open", hurry: false });
  });
});

describe("retry gesture", () => {
  const quarters = (moves: readonly string[]) => moves.flatMap((m) => (m.includes("2") ? [m[0], m[0]] : [m]));
  test("four turns of the bottom face the same way, either way", () => {
    for (const m of ["U", "U'"]) {
      const g = createRetryGesture();
      expect(g.push(m, 0)).toBe(false);
      g.arm("U");
      expect([0, 200, 400, 600].map((t) => g.push(m, t))).toEqual([false, false, false, true]);
    }
  });
  test("not with another turn between, the other way, too slowly, or once solving", () => {
    const run = (moves: string, gap = 200, before?: (g: ReturnType<typeof createRetryGesture>) => void) => {
      const g = createRetryGesture();
      g.arm("U");
      before?.(g);
      return moves.split(" ").some((m, i) => g.push(m, i * gap));
    };
    expect(run("U U R U U")).toBe(false);
    expect(run("U U U' U U U")).toBe(false);
    expect(run("D D D D")).toBe(false);
    expect(run("U U U U", 1000)).toBe(false);
    expect(run("U U U U", 200, (g) => g.disarm())).toBe(false);
  });
  test("a turn that comes in together with the last of the four is no part of what was turned before", () => {
    const split = (moves: string, times: number[], endedAt: number) => {
      const { turned, after } = aroundGesture(at(moves, times), endedAt);
      return [turned.map((m) => m.move).join(" "), after.map((m) => m.move).join(" ")];
    };
    expect(split("U U U U", [0, 1, 2, 3], 3)).toEqual(["", ""]);
    expect(split("U U U U R", [0, 1, 2, 3, 4], 3)).toEqual(["", "R"]);
    expect(split("R F U U U U B", [0, 1, 2, 3, 4, 5, 6], 5)).toEqual(["R F", "B"]);
    expect(split("R U U U U B", [7, 7, 7, 7, 7, 7], 7)).toEqual(["R", "B"]);
  });
  test("no scramble sets it off, even right after an attempt that ended on that face", () => {
    const random = seededRandom(3);
    for (let i = 0; i < 15; i++) {
      const g = createRetryGesture();
      ["U", "U"].forEach((m, k) => g.push(m, k * 100)); // the end of the attempt
      g.arm("U");
      const moves = randomScramble({ random }).moves.map(formatMove);
      expect(quarters(moves).some((m, k) => g.push(m, 300 + k * 100))).toBe(false);
    }
  }, 60_000); // the scrambler's tables are built first
});

describe("which turn finished it", () => {
  const frame = frameForBottom("U");
  test("also when more turns came in the same moment", () => {
    const def = trainerById("cross")!;
    // Scrambled with F R: solved again after R' F', and then someone goes on with L.
    const caseState = applyMoves(solvedState(), "F R");
    const watched = { def, frame, variant: "", slots: [], caseState };
    const found = unchecked(watched, [{ move: "R'" }, { move: "F'" }, { move: "L" }], 0);
    expect(found.at(-1)).toMatchObject({ turns: 2, done: true });
    expect(unchecked(watched, [{ move: "R'" }], 1)).toEqual([]);
  });
  test("the local check agrees with the solver for the cross", () => {
    const random = seededRandom(11);
    const def = trainerById("cross")!;
    const solver = stageSolver(CFOP_TRAINERS.cross());
    for (let i = 0; i < 8; i++) {
      const state = randomScramble({ random, frame }).state;
      const solution = solver.solve(state, { frame })[0];
      const all = unchecked({ def, frame, variant: "", slots: [], caseState: state }, solution.map((m) => ({ move: formatMove(m) })), 0);
      expect(all.map((x) => x.done)).toEqual(solution.map((_, k) => k === solution.length - 1));
    }
  }, 60_000);
  test("an xcross needs its pair as well", () => {
    // Letters of the frame it is solved in: white below, so L is the physical side with the BL slot.
    const def = trainerById("xcross")!;
    const side = frame.face.L;
    const caseState = applyMoves(solvedState(), `${side} ${frame.face.U} ${side}'`);
    const done = (moves: string[]) =>
      unchecked({ def, frame, variant: "BL", slots: [], caseState }, moves.map((move) => ({ move })), 0).map((x) => x.done);
    expect(done([side, `${frame.face.U}'`, `${side}'`])).toEqual([false, false, true]);
    expect(done([`${frame.face.U}`])).toEqual([false]); // the cross alone is there all along
  });
});

describe("a coach block", () => {
  const cross = trainerById("cross")!;
  const request = { type: "cross" as const, level: 6, bottom: "D" as const, virtual: false, caseState: solvedState(), block: { id: "b", cross: { maxPauseMs: 400, maxMoves: 8 } } };
  test("runs at its own length and by its own mark, whatever the user has set", () => {
    const own = { ...DEFAULT_SETTINGS, trainMode: "free" as const, virtual: true, planSeconds: 5, difficulty: { cross: "mixed" as const } };
    const s = forBlock(request, own);
    expect([trainModeOf(cross, s), difficultyOf(cross, s), currentLevel(cross, s), planLimit(cross, s), s.virtual, s.bottom.cross]).toEqual(["plan", "fixed", 6, 0, false, "D"]);
    expect(s.passMark).toEqual({ maxOver: 2, maxPauseMs: 400 }); // 8 moves at most
    expect(own.difficulty.cross).toBe("mixed");
  });
  test("cross + two pairs: a wait of its own for the second", () => {
    const s = forBlock({ ...request, type: "cross-pairs", level: 2, block: { id: "b", cross: { maxPauseMs: 500, maxWaitMs: 900, maxSecondWaitMs: 700 } } }, DEFAULT_SETTINGS);
    expect([s.type, pairWait(s), secondWait(s), trainModeOf(trainerById("cross-pairs")!, s), s.levels["cross-pairs"]]).toEqual(["cross-pairs", 900, 700, "plan", 2]);
  });
  test("a block without a mark of its own leaves the user's", () => {
    const pair = forBlock({ ...request, type: "cross-pair", level: 3, block: { id: "b", cross: { maxPauseMs: 500, maxWaitMs: 1100 } } }, { ...DEFAULT_SETTINGS, autoWait: { ms: 700, since: 0 } });
    expect([pairWait(pair), pair.passMark.maxPauseMs, pair.levels["cross-pair"], pair.trainMode]).toEqual([1100, 500, 3, "plan"]);
    // no mark for the number of moves: none is judged
    expect(pair.passMark.maxOver).toBe(Infinity);
    const s = forBlock({ ...request, type: "f2l", level: undefined, slots: ["BL"], block: { id: "b" } }, DEFAULT_SETTINGS);
    expect([s.type, s.slots, s.passMark]).toEqual(["f2l", ["BL"], DEFAULT_PASS_MARK]);
  });
});

describe("settings", () => {
  const cross = trainerById("cross")!;
  test("nothing saved: plan mode without a limit, yellow on top throughout, adapting from 5 moves", () => {
    const s = readSettings(null, false);
    expect([s.grip, trainModeOf(cross, s), difficultyOf(cross, s), currentLevel(cross, s), planLimit(cross, s)]).toEqual(["solve", "plan", "auto", 5, 0]);
    expect(drawLevel(cross, { ...s, difficulty: { cross: "mixed" } }, () => 0.5)).toBe(6);
    expect(drawLevel(trainerById("oll")!, s)).toBeNull();
  });
  test("saved by the old version: the grip switch either way becomes 'solve'; a level is where adapting starts", () => {
    for (const scrambleAsHeld of [true, false]) {
      const s = readSettings({ type: "xcross", levels: { cross: 6, fb: 4 }, scrambleAsHeld, bottom: { cross: "F" }, virtual: true }, false);
      expect(s.grip).toBe("solve");
      expect("scrambleAsHeld" in s).toBe(false);
      expect([s.type, s.bottom.cross, s.bottom.roux, s.virtual]).toEqual(["xcross", "F", "D", true]);
      expect([difficultyOf(cross, s), currentLevel(cross, s)]).toEqual(["auto", 6]);
      const fb = trainerById("fb")!;
      expect([difficultyOf(fb, s), currentLevel(fb, s)]).toEqual(["fixed", 4]);
      expect(difficultyOf(fb, readSettings({ levels: { fb: 4 } }, true))).toBe("auto");
    }
  });
  test("choices saved since stay, whatever the old Ladder key says", () => {
    const s = readSettings({ difficulty: { cross: "mixed" }, planSeconds: 10 }, true);
    expect([difficultyOf(cross, s), planLimit(cross, s)]).toEqual(["mixed", 10]);
  });
  test("a limit reached by adapting is only there in plan mode", () => {
    const s = readSettings({ difficulty: {}, autoSteps: { cross: { length: null, limit: 10, since: 3 } } }, false);
    expect(planLimit(cross, s)).toBe(10);
    expect(autoState(cross, { ...s, trainMode: "free" })!.at).toEqual({ length: null, limit: 0, since: 3 });
    expect(planLimit(cross, { ...s, trainMode: "free" })).toBe(0);
  });
  test("broken values fall back", () => {
    const s = readSettings({ type: "nope", slots: [], grip: 3, planSeconds: 99, passMark: { maxOver: 1 } }, false);
    expect(s).toMatchObject({ type: "cross", slots: ["FR"], grip: "solve", planSeconds: 0, passMark: { maxOver: 1, maxPauseMs: 500 } });
    expect(readSettings("x", false)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("suggestion and trends", () => {
  test("the shortest solution that starts like yours", () => {
    expect(suggest(["R", "U2'", "F"], ["D L", "R U2 B", "R D"])).toEqual({ tokens: ["R", "U2", "B"], alg: "R U2 B", shared: 2 });
    expect(suggest(["R"], [])).toBeNull();
  });
  test("compares ten with the ten before, not with too few", () => {
    const t = trend([...Array(10).fill(3), ...Array(10).fill(2)]);
    expect([t.now, t.before, t.values.length]).toEqual([2, 3, 20]);
    expect(trend([1, 2, undefined, 3]).before).toBeNull();
    expect(trend([]).now).toBeNull();
  });
});

/** Where each edge place (position x 2 + flip) goes under a turn, read off cubecore's own. */
function edgeMove(move: string): number[] {
  const { ep, eo } = toCubies(applyMoves(solvedState(), move))!;
  return Array.from({ length: 24 }, (_, v) => {
    const to = ep.indexOf(v >> 1);
    return to * 2 + ((v & 1) ^ eo[to]);
  });
}
