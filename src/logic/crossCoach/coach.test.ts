import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { FACES, FRAMES, type Face, type Frame, type State, applyMoves, checks, formatMove, parseAlg, reframe, solvedState, transformMoves, unreframe, view } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import { type StageDef, randomState, seededRandom, stageSolver } from "@wodzik/cubecore/solve";
import { BOTTOM_COLOURS, frameForBottom } from "../trainerCatalog";
import { type CrossSolver, crossCandidates, distinctSolutions, isTidy } from "./candidates";
import { coachCrossWith } from "./coach";
import { compareWithCoached } from "./compare";
import { crossKey, isCrossDone, parseTokens, readCross, tokensOf, turn, turnAll } from "./crossModel";
import { NOTICEABLE, afterRotation, effortOf } from "./effort";
import { solutionSteps } from "./steps";
import type { CoachedSolution } from "./types";

const cross = CFOP_TRAINERS.cross();
const solver: CrossSolver = {
  stageSolve: async (stage, state, o) => stageSolver(stage as StageDef).solve(state, o),
  stageDistance: async (stage, state, o) => stageSolver(stage as StageDef).distance(state, o),
};
const WHITE_DOWN = frameForBottom("U");
const effort = (alg: string) => effortOf(parseTokens(alg.split(" "))).effort;
/** The physical state a held solution solves. */
const caseFor = (alg: string, frame = WHITE_DOWN): State => unreframe(applyMoves(solvedState(), parseAlg(alg).reverse().map((m) => ({ ...m, amount: m.amount === 2 ? 2 : m.amount === 1 ? -1 : 1 }) as typeof m)), frame);
const coach = (state: State, frame = WHITE_DOWN, options = {}) => coachCrossWith(solver, state, frame, options);
const states = (n: number, seed: number): State[] => {
  const random = seededRandom(seed);
  return Array.from({ length: n }, () => randomState({ random }));
};

const NORMAL: Record<string, [number, number]> = { R: [1, 0], L: [-1, 0], F: [0, 1], B: [0, -1] };
const colour = (face: Face) => BOTTOM_COLOURS.find(([f]) => f === face)![1].toLowerCase();
/**
 * On stickers, without the coach's own model: how many D turns would put the
 * "white-red" edge home (−1: none, it is not on the bottom the right way up).
 */
function turnsHome(held: State, name: string, frame: Frame): number {
  const side = FACES.find((f) => f in NORMAL && name === `${colour(frame.face.D)}-${colour(frame.face[f])}`)!;
  const [x, z] = NORMAL[side];
  const home = checks.cubieAt(x, -1, z);
  return [0, 1, 2, 3].find((k) => checks.cubieSolved(applyMoves(held, Array(k).fill("D").join(" ")), home)) ?? -1;
}

function checkSteps(s: CoachedSolution, state: State, frame: Frame) {
  const held = reframe(state, frame);
  let at = 0;
  const inSoFar = new Set<string>();
  for (const [i, step] of s.steps.entries()) {
    expect(step.from).toBe(at);
    expect(step.to).toBeGreaterThan(step.from);
    at = step.to;
    const now = applyMoves(held, s.tokens.slice(0, step.to).join(" "));
    const before = applyMoves(held, s.tokens.slice(0, step.from).join(" "));
    const [, main, already] = /^(.*?)(?: \((.*) already on the bottom\))?$/.exec(step.label)!;
    const edges = (text: string) => [...text.toLowerCase().matchAll(/[a-z]+-[a-z]+/g)].map((m) => m[0]);
    const part = (end: RegExp) => main.split(/, (?=still)|(?<=in|now), /).filter((p) => end.test(p)).flatMap(edges);
    if (already) for (const e of edges(already)) inSoFar.add(e);
    if (already) expect(i).toBe(0);
    const arrived = part(/ in$/);
    for (const e of arrived) {
      expect(inSoFar.has(e)).toBe(false);
      inSoFar.add(e);
    }
    for (const e of part(/out for now$/)) {
      expect(turnsHome(before, e, frame)).toBeGreaterThanOrEqual(0);
      expect(inSoFar.has(e)).toBe(false);
    }
    // Everything said to be in is there, and right relative to each other.
    const offsets = new Set([...inSoFar].map((e) => turnsHome(now, e, frame)));
    expect(offsets.size).toBe(1);
    expect(offsets.has(-1)).toBe(false);
    if (arrived.length) expect(offsets.has(0)).toBe(!main.includes("still to be aligned"));
    else {
      expect(main).toBe("Cross lined up with the centres");
      expect(offsets.has(0)).toBe(true);
      expect(i).toBe(s.steps.length - 1);
      expect(s.tokens.slice(step.from).every((t) => t[0] === "D")).toBe(true);
    }
  }
  expect(at).toBe(s.tokens.length);
  expect(inSoFar.size).toBe(4);
}

setDefaultTimeout(60_000); // hundreds of cubes, and other work may share the machine

describe("crossCandidates", () => {
  it("finds every solution of optimal + 1 moves (against the solver's own exhaustive search)", async () => {
    // StageSolver.search is private: fine to check against, not to build on.
    const inner = stageSolver(cross) as unknown as { read(s: State, f: Frame): { vals: number[] }; search(v: number[], flip: number, depth: number, all: boolean, limit: number): number[][] };
    for (const held of states(60, 11)) {
      const found = (await crossCandidates(held, solver))!;
      const { vals } = inner.read(held, FRAMES[0]);
      const longer = inner.search(vals, 0, found.optimal + 1, true, 1e6);
      // Ours leaves out turns that touch no cross edge: they are padding.
      const start = readCross(held)!;
      const wanted = longer.filter((s) => {
        let at = start;
        return s.every((m) => {
          const next = turn(at, m);
          const idle = crossKey(next) === crossKey(at) || (isCrossDone(next) && m !== s[s.length - 1]);
          at = next;
          return !idle;
        });
      });
      const key = (list: number[][]) => list.map((s) => s.join()).sort();
      expect(key(found.solutions.filter((s) => s.length > found.optimal))).toEqual(key(wanted));
    }
  });

  it("keeps no padded solution and no second order of the same one", async () => {
    for (const held of states(60, 12)) {
      const { start, optimal, solutions } = (await crossCandidates(held, solver))!;
      const groups = await distinctSolutions(start, solutions);
      const seen = new Set<string>();
      for (const group of groups) {
        for (const s of group) {
          expect(isTidy(s)).toBe(true);
          expect(seen.has(s.join())).toBe(false);
          seen.add(s.join());
          if (s.length > optimal) for (let k = 0; k < s.length; k++) expect(isCrossDone(turnAll(start, s.filter((_, j) => j !== k)))).toBe(false);
        }
        // Orders of one idea are made of the same turns.
        expect(new Set(group.map((s) => [...s].sort().join())).size).toBe(1);
      }
      expect(groups.some((g) => g[0].length === optimal)).toBe(true);
    }
  });

  it("turns that commute are one solution: R2 L2 and L2 R2", async () => {
    const { start, solutions } = (await crossCandidates(reframe(caseFor("R2 L2"), WHITE_DOWN), solver, { slack: 0 }))!;
    expect((await distinctSolutions(start, solutions)).length).toBe(1);
  });
});

describe("coachCross", () => {
  it("solves the cross, in steps that say what is true: a few hundred random cubes over all six bottoms", async () => {
    const bottoms = BOTTOM_COLOURS.map(([f]) => frameForBottom(f));
    for (const [i, state] of states(300, 13).entries()) {
      const frame = i < 240 ? bottoms[i % 6] : FRAMES[i % 24];
      const optimum = stageSolver(cross).distance(state, { frame });
      const list = await coach(state, frame);
      expect(list.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThanOrEqual(5);
      expect(new Set(list.map((s) => `${s.front}: ${s.alg}`)).size).toBe(list.length);
      expect(list.some((s) => s.over === 0)).toBe(true);
      // Easiest first; one more move leads only when it is noticeably easier.
      const shortest = list.find((s) => s.over === 0)!;
      if (list[0].over) expect(shortest.effort - list[0].effort).toBeGreaterThanOrEqual(NOTICEABLE);
      const rest = list.filter((s) => s !== list[0]).map((s) => s.effort);
      expect(rest).toEqual([...rest].sort((a, b) => a - b));
      if (list[0].over || list[0] !== shortest) expect(list[0].effort).toBe(Math.min(...list.map((s) => s.effort)));
      for (const s of list) {
        expect(s.alg).toBe(s.tokens.join(" "));
        expect(s.moves).toBe(s.tokens.length);
        expect(s.over).toBe(s.moves - optimum);
        expect([0, 1]).toContain(s.over);
        // As the player shows it, and as the physical cube is turned.
        const held = s.frame ?? frame;
        expect(checks.crossSolved(applyMoves(view(state, held), s.alg))).toBe(true);
        expect(checks.crossSolved(view(applyMoves(state, transformMoves(parseAlg(s.alg), held)), held))).toBe(true);
        checkSteps(s, state, held);
        checkReasons(s, list);
        expect(s.front).toBe(s.frame && colour(s.frame.face.F));
        if (s.frame) expect(s.frame.face.D === frame.face.D && s.frame.id !== frame.id).toBe(true);
      }
    }
  });

  function checkReasons(s: CoachedSolution, list: CoachedSolution[]) {
    expect(s.reasons.length).toBeLessThanOrEqual(3);
    expect(new Set(s.reasons).size).toBe(s.reasons.length);
    const faces = new Set(s.tokens.map((t) => t[0]));
    const shortest = list.find((o) => o.over === 0)!;
    for (const r of s.reasons) {
      const no = /no ([RLFB])(?: or ([RLFB]))*(?: or ([RLFB]))* moves(?: with|$)/.exec(r);
      if (no) for (const f of r.slice(r.indexOf("no ")).match(/[RLFB]/g)!) expect(faces.has(f)).toBe(false);
      const all = /all ([RLUDF ]+)$/.exec(r);
      if (all) expect([...faces].sort()).toEqual(all[1].split(" ").sort());
      if (r.startsWith("one more move")) expect(s.over).toBe(1);
      if (r.includes("but")) expect(s.effort).toBeLessThan(shortest.effort);
      if (r === "as short as possible") expect(s.over === 0 && list.some((o) => o.over > 0)).toBe(true);
      if (r.includes("no half turns")) expect(s.alg).not.toContain("2");
      if (r.includes("fewer half turns")) expect(s.alg.split("2").length).toBeLessThan(shortest.alg.split("2").length);
      if (r === "no regrip") expect(faces.has("B")).toBe(false);
      if (r.includes("in front")) expect(r.endsWith(`with ${s.front} in front`)).toBe(true);
      // Only what sets it apart.
      if (!r.includes("in front")) expect(list.length > 1 && list.every((o) => o.reasons.includes(r))).toBe(false);
    }
  }

  it("the cross already solved, moved centres and limit 0 give nothing", async () => {
    expect(await coach(solvedState())).toEqual([]);
    expect(await coach(caseFor("U"))).toEqual([]);
    expect(await coach(applyMoves(solvedState(), "M"))).toEqual([]);
    expect(await coach(caseFor("R F"), WHITE_DOWN, { limit: 0 })).toEqual([]);
  });

  it("slack and limit", async () => {
    const [state] = states(1, 14);
    const optimal = await coach(state, WHITE_DOWN, { slack: 0 });
    expect(optimal.every((s) => s.over === 0)).toBe(true);
    const all = await coach(state, WHITE_DOWN, { limit: 1000 });
    expect(all.length).toBeGreaterThan(5);
    expect((await coach(state, WHITE_DOWN, { limit: 1 }))[0].alg).toBe(all[0].alg);
    expect((await coach(state, WHITE_DOWN, { slack: 5, limit: 1000 })).length).toBe(all.length);
  });

  it("stops when aborted, before and on the way", async () => {
    const [state] = states(1, 15);
    await expect(coach(state, WHITE_DOWN, { signal: AbortSignal.abort() })).rejects.toThrow();
    const abort = new AbortController();
    let asked = 0;
    const counting: CrossSolver = {
      stageSolve: solver.stageSolve,
      stageDistance: (...args) => {
        if (++asked === 1) abort.abort(new Error("next case"));
        return solver.stageDistance(...args);
      },
    };
    await expect(coachCrossWith(counting, state, WHITE_DOWN, { signal: abort.signal })).rejects.toThrow("next case");
    expect(asked).toBeLessThanOrEqual(150);
  });
});

describe("steps", () => {
  const steps = (alg: string) => solutionSteps(readCross(reframe(caseFor(alg), WHITE_DOWN))!, parseTokens(alg.split(" ")), WHITE_DOWN).map((s) => s.label);
  // White down, green front: orange is on the right, red on the left.
  it("one edge a turn, colours of the actual sides", () => {
    expect(steps("R F")).toEqual(["White-orange edge in (white-red and white-blue already on the bottom)", "White-green edge in"]);
  });
  it("two opposite sides turned together are one step", () => {
    expect(steps("F R L'")).toEqual(["White-green edge in (white-blue already on the bottom)", "White-orange and white-red in"]);
  });
  it("a last D turn is a step of its own", () => {
    expect(steps("F D").at(-1)).toBe("Cross lined up with the centres");
  });
  it("an edge taken out and put back is said to be", async () => {
    const labels = (await Promise.all(states(30, 16).map((s) => coach(s, WHITE_DOWN, { limit: 1000 })))).flat().flatMap((s) => s.steps.map((x) => x.label));
    expect(labels.some((l) => l.includes("back in"))).toBe(true);
    expect(labels.some((l) => l.includes("out for now"))).toBe(true);
  });
});

describe("effort (a rule of thumb: cases with a clear answer)", () => {
  const easier: [string, string, string][] = [
    ["R U F", "R U B", "B is the worst face"],
    ["R U R' U' F", "B2 D B", "even at two more moves"],
    ["U R U", "F R F", "U before F"],
    ["R U R'", "R2 U R2", "half turns cost"],
    ["R", "R2", "but less than two turns"],
    ["R2 U", "R U R U", "but less than two turns"],
    ["R F R' F R", "R F R F R", "the same way three times needs a regrip"],
    ["R L' F", "R F L'", "opposite sides together leave a hand free"],
    ["R L U", "F B U", "except F with B"],
    ["R' F", "R F2", "quarter before half"],
    ["R D R'", "F D F'", "R before F"],
  ];
  for (const [a, b, why] of easier) it(`${a} is easier than ${b}: ${why}`, () => expect(effort(a)).toBeLessThan(effort(b)));

  it("after turning the cube the same turns have other names", () => {
    const y = (alg: string, r: "y" | "y'" | "y2") => tokensOf(afterRotation(parseTokens(alg.split(" ")), r)).join(" ");
    expect(y("B U R2 D'", "y2")).toBe("F U L2 D'");
    expect(y("R F L B", "y")).toBe("F L B R");
    expect(y("R F L B", "y'")).toBe("B R F L");
  });
});

describe("ranking on read cases (scrambled white up, green front; solved white down, green front)", () => {
  const of = (scramble: string) => coach(applyMoves(solvedState(), scramble));
  it("one more move to stay off B", async () => {
    const [top, ...rest] = await of("U L B' R2 L2 U2 B R' L D' F' L D F2 U R2 L2 B2 D B2 U2");
    expect(top.alg).toBe("U' L U' D' F' R L");
    expect(top.reasons[0]).toBe("one more move, but no B moves");
    expect(rest.find((s) => s.over === 0)?.alg).toContain("B");
  });
  it("short and comfortable: the shortest wins, as held", async () => {
    const [top] = await of("R' U2 R' D L U L U2 B' U R2 F2 R2 U2 D F2 D' L2 D R2 D2");
    expect(top).toMatchObject({ alg: "L F D' R", over: 0 });
    expect(top.frame).toBeUndefined();
  });
  it("another side in front when that keeps it off B", async () => {
    const [top] = await of("U D' R F' L U2 B2 U L2 D2 F' D' F2 R2 U' F2 U' F2 U F2 R2");
    expect(top).toMatchObject({ alg: "F U L R2 D' R", over: 0, front: "orange" });
    expect(top.reasons).toContain("no B moves with orange in front");
  });
  it("B becomes rare at the top: the front is free", async () => {
    const tops = await Promise.all(states(100, 19).map(async (s) => (await coach(s, WHITE_DOWN, { limit: 1 }))[0]));
    expect(tops.filter((s) => s.tokens.some((t) => t[0] === "B")).length).toBeLessThan(18); // about half of them with the front fixed
  });
  it("a front is not changed for next to nothing", () => {
    // L U and R U turn alike: turning the cube for it would only cost orientation.
    return coach(caseFor("L U L")).then(([top]) => expect(top.front).toBeUndefined());
  });
});

describe("compareWithCoached", () => {
  const state = applyMoves(solvedState(), "U L B' R2 L2 U2 B R' L D' F' L D F2 U R2 L2 B2 D B2 U2");
  const physical = (alg: string) => transformMoves(parseAlg(alg), WHITE_DOWN).map(formatMove);
  const compare = async (alg: string) => compareWithCoached(state, WHITE_DOWN, physical(alg), await coach(state))!;

  it("turned as coached, half turns as two quarters, commuting turns either way", async () => {
    expect(await compare("U' L D' U' F' L R")).toMatchObject({ closest: 0, divergedAt: null, solved: true, moves: 7, advice: "You turned the easiest solution: nothing to change." });
  });
  it("says where it parted, on the user's own move index", async () => {
    // Follows the easiest for U' L, then goes astray with F.
    const c = await compare("U' L F R U R'");
    expect(c).toMatchObject({ closest: 0, divergedAt: 2, solutionFrom: 2, solved: false });
    expect(c.advice).toBe("After your first 2 moves, turn U' D' F' instead of F to bring white-green in.");
  });
  it("a turn taken straight back is not a parting, but counts", async () => {
    const c = await compare("U' R R' L U' D' F' R L");
    expect(c).toMatchObject({ closest: 0, divergedAt: null, moves: 9, solved: true });
    expect(c.advice).toBe("Your way was right; turned without the extra moves it is 7 moves.");
  });
  it("stopped half way", async () => {
    const c = await compare("U' L");
    expect(c).toMatchObject({ closest: 0, divergedAt: 2, solved: false });
    expect(c.advice).toBe("After your first 2 moves, turn U' D' F' to bring white-green in.");
  });
  it("a harder solution of the list points to the easiest, whatever front each has", async () => {
    const list = await coach(state);
    const hard = list.findIndex((s) => s.over === 0);
    expect(list[hard].front).toBe("orange");
    const own = transformMoves(parseAlg(list[hard].alg), list[hard].frame!).map(formatMove);
    const c = compareWithCoached(state, WHITE_DOWN, own, list)!;
    expect(c).toMatchObject({ closest: hard, divergedAt: null });
    expect(c.advice).toBe(`Your solution works; ${list[0].alg} should be easier.`);
  });
  it("another start altogether: no shared moves, one sentence", async () => {
    const c = await compare("D2 B R B' R");
    expect(c).toMatchObject({ divergedAt: 0, solutionFrom: 0 });
    expect(c.advice).toMatch(/^Start with .* instead of D2 to bring .*\.$/);
  });
  it("names the front its advice is lettered for", async () => {
    const red = applyMoves(solvedState(), "U D' R F' L U2 B2 U L2 D2 F' D' F2 R2 U' F2 U' F2 U F2 R2");
    const c = compareWithCoached(red, WHITE_DOWN, ["D"], await coach(red))!;
    expect(c.advice).toBe("Start with F with orange in front instead of D to bring white-green in.".replace("instead of D", "instead of U"));
  });
  it("holds together for any moves, and gives null for nothing", async () => {
    const random = seededRandom(17);
    const faces = "URFDLB";
    for (const s of states(60, 18)) {
      const list = await coach(s);
      const own = Array.from({ length: 1 + Math.floor(random() * 14) }, () => faces[Math.floor(random() * 6)] + ["", "'"][Math.floor(random() * 2)]);
      const c = compareWithCoached(s, WHITE_DOWN, own, list)!;
      expect(list[c.closest]).toBeDefined();
      if (c.divergedAt !== null) expect(c.divergedAt >= 0 && c.divergedAt <= own.length).toBe(true);
      expect(c.advice).toMatch(/^[A-Z][^.]*\.$/);
    }
    expect(compareWithCoached(state, WHITE_DOWN, [], await coach(state))).toBeNull();
    expect(compareWithCoached(state, WHITE_DOWN, ["R"], [])).toBeNull();
  });
});
