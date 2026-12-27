import { describe, expect, test } from "bun:test";
import { type State, applyMoves, encodeState, reframe, solvedState } from "@wodzik/cubecore/core";
import { seededRandom } from "@wodzik/cubecore/solve";
import type { TrainerAttempt, TrainerType } from "../../types/trainer";
import { D, type CrossState, EDGES, TOKENS, bottomOffset, crossKey, faceOf, isCrossDone, parseTokens, readCross, turn, turnAll } from "../crossCoach/crossModel";
import { edgeNames } from "../crossCoach/steps";
import { frameForBottom, trainerById } from "../trainerCatalog";
import { drawDrill, drillTask, ideaTurns, ideaWay, needsIdea, shortestWays, sideTurns, turnText, wrongEdges } from "./ideaDrill";
import { DRILL_OF, type DrillHelp, type DrillIdea } from "./ideaText";
import { afterDrill, drillRecord, ideaKnown, missingIdea, seenDrill } from "./ideaTry";
import { EXAMPLES, lessonExample } from "./ideaLesson";
import { DEFAULT_PASS_MARK, misses, passes, verdict } from "./passMark";
import { stepChange, stepIndex, stepResults, stepsFor } from "./progression";
import { crossTable, shortScramble } from "./shortScramble";
import { physicalMoves } from "./ideaTestHelp";

const W = frameForBottom("U");
const NAMES = edgeNames(W);
const IDEAS: DrillIdea[] = ["along", "bottom"];
const { distance, byLength } = crossTable();
const dist = (s: CrossState) => distance[crossKey(s)];

describe("in, ready, wrong", () => {
  test("is how many turns of a side an edge needs, for every place it can be in", () => {
    // Fewest side turns to the bottom the right way round, wherever the bottom stands; counted.
    for (let v = 0; v < 24; v++) {
      let layer = [v];
      let n = 0;
      const seen = new Set(layer);
      const isIn = (x: number) => bottomOffset([x, 0, 0, 0] as unknown as CrossState, 0) !== null;
      const free = (xs: number[]) => {
        // Turns of the top and the bottom cost no side turn.
        const all = new Set(xs);
        for (const x of all) for (const m of [0, 1, 2, 9, 10, 11]) all.add(turn([x, 0, 0, 0] as unknown as CrossState, m)[0]);
        return [...all];
      };
      layer = free(layer);
      while (!layer.some(isIn)) {
        layer.forEach((x) => seen.add(x));
        layer = free(layer.flatMap((x) => Array.from({ length: 18 }, (_, m) => turn([x, 0, 0, 0] as unknown as CrossState, m)[0])));
        n++;
      }
      expect(sideTurns(v)).toBe(n as 0);
    }
  });
});

describe("which crosses need the idea", () => {
  test("the shares counted over every cross (docs/coach/17-cross-theory.md), on a sample", () => {
    const random = seededRandom(5);
    const n = 3000;
    const count = { along: 0, bottom: 0, both: 0 };
    for (let i = 0; i < n; i++) {
      const s = byLength[6][Math.floor(random() * byLength[6].length)];
      const [a, b] = IDEAS.map((x) => needsIdea(s, x));
      if (a && b) count.both++;
      else if (a) count.along++;
      else if (b) count.bottom++;
    }
    expect(count.along / n).toBeCloseTo(0.18, 1);
    expect(count.bottom / n).toBeCloseTo(0.27, 1);
    expect(count.both / n).toBeCloseTo(0.33, 1);
  });

  test("needing it means: every shortest way has it", () => {
    const random = seededRandom(6);
    for (let i = 0; i < 300; i++) {
      const s = byLength[6][Math.floor(random() * byLength[6].length)];
      const ways = shortestWays(s);
      expect(ways.every((w) => w.length === 6 && isCrossDone(turnAll(s, w)))).toBe(true);
      for (const idea of IDEAS) expect(needsIdea(s, idea)).toBe(ways.every((w) => ideaTurns(s, w, idea).length > 0));
    }
  });

  test("the exercise draws them: of 6 and only this idea with something said, two in three with nothing said", () => {
    const random = seededRandom(7);
    for (const idea of IDEAS) {
      const other = idea === "along" ? "bottom" : "along";
      for (const help of ["named", "told"] as const)
        for (let i = 0; i < 60; i++) {
          const s = drawDrill(idea, help, 6, random);
          expect([dist(s), needsIdea(s, idea), needsIdea(s, other)]).toEqual([6, true, false]);
          if (help === "named") expect(ideaWay(s, idea)!.visible).toBe(true);
        }
      const all = Array.from({ length: 300 }, () => drawDrill(idea, "none", 7, random));
      expect(all.filter((s) => needsIdea(s, idea)).length / 300).toBeCloseTo(0.67, 1);
    }
  });
});

describe("what is said is true of the cube", () => {
  test("before the first turn", () => {
    const random = seededRandom(8);
    for (let i = 0; i < 150; i++) {
      const s = drawDrill("along", "named", 6, random);
      const way = ideaWay(s, "along")!;
      const text = drillTask(s, "along", "named", NAMES, way);
      const n = wrongEdges(s).length;
      expect(text).toStartWith(["", "Only", "Two edges lie wrong", "Three edges lie wrong", "Four edges lie wrong"][n]);
      expect(wrongEdges(s).map((e) => NAMES[e]).some((x) => text.includes(x))).toBe(true);
      expect(text).toEndWith("Which turn puts another edge in and brings it along?");

      const b = drawDrill("bottom", "named", 6, random);
      const e = ideaWay(b, "bottom")!.turn.edge;
      expect(drillTask(b, "bottom", "named", NAMES, ideaWay(b, "bottom")!)).toContain(`${NAMES[e]} is ready`.slice(1));
      expect(sideTurns(b[e])).toBe(1);
    }
  });

  test("the turn of the way shown does what is said of it", () => {
    const random = seededRandom(9);
    for (const idea of IDEAS)
      for (let i = 0; i < 100; i++) {
        const s = drawDrill(idea, "told", 6, random);
        const way = ideaWay(s, idea)!;
        const { at, edge, inAt } = way.turn;
        const [before, after] = [turnAll(s, way.plain.slice(0, at)), turnAll(s, way.plain.slice(0, at + 1))];
        if (idea === "along") {
          expect([sideTurns(before[edge]) > 0, sideTurns(after[edge]), sideTurns(before[way.turn.with!]), sideTurns(after[way.turn.with!])]).toEqual([true, 0, 2, 1]);
        } else {
          expect(faceOf(way.plain[at])).toBe(D);
          const there = turnAll(s, way.plain.slice(0, inAt + 1));
          expect([sideTurns(there[edge]), inAt > at]).toEqual([0, true]);
        }
        // Turned at once in the hold it is written for.
        expect(isCrossDone(turnAll(s, way.plain))).toBe(true);
      }
  });

  test("the lessons: ways of 6 that solve their scramble, and what is said of each turn", () => {
    for (const idea of IDEAS)
      for (const which of ["shown", "along"] as const) {
        for (const bottom of ["U", "D", "F"] as const) {
          const e = lessonExample(idea, which, bottom);
          const names = edgeNames(e.frame);
          const start = readCross(reframe(e.state, e.frame))!;
          const all = EXAMPLES[idea][which];
          expect(all.way.split(" ")).toHaveLength(6);
          // From the scramble itself the whole way solves the cross, in the shortest way, and needs the idea.
          const rest = all.way.split(" ").slice(all.from);
          expect(isCrossDone(turnAll(start, parseTokens(rest)))).toBe(true);
          expect(dist(start)).toBe(rest.length);
          expect(e.texts).toHaveLength(e.tokens.length + 1);
          expect(ideaTurns(start, parseTokens(e.tokens), idea).length).toBeGreaterThan(0);
          let s = start;
          e.tokens.forEach((t, i) => {
            const next = turn(s, parseTokens([t])[0]);
            for (const x of EDGES) {
              if (e.texts[i + 1].includes(`puts ${names[x]} in`)) expect(sideTurns(next[x])).toBe(0);
              if (e.texts[i + 1].includes(`brings ${names[x]} along`)) expect([sideTurns(s[x]), sideTurns(next[x])]).toEqual([2, 1]);
            }
            s = next;
          });
        }
      }
    expect(lessonExample("along", "shown", "U").texts[0]).toBe("White-orange lies wrong: its white is on a side, so it needs two turns.");
  });

  test("a turn of the bottom with nothing to put in afterwards takes them home", () => {
    const s = turn([8, 10, 12, 14] as CrossState, 9);
    expect(turnText(s, [11], 0, NAMES)).toBe("D' turns them all home.");
  });
});

// ─── made-up solvers ───

const allowed = (from: CrossState, m: number, to: CrossState, idea: DrillIdea) => (idea === "along" ? !ideaTurns(from, [m], idea).length : faceOf(m) !== D || isCrossDone(to));
/** How long every cross is for somebody who never uses the idea, counted back from the solved one. */
const lengths = Object.fromEntries(IDEAS.map((idea) => {
  const out = new Int8Array(24 ** 4).fill(-1);
  let layer = [byLength[0][0]];
  out[crossKey(layer[0])] = 0;
  for (let d = 1; layer.length; d++) {
    const next: CrossState[] = [];
    for (const to of layer)
      for (let m = 0; m < 18; m++) {
        const from = turn(to, faceOf(m) * 3 + (2 - (m % 3)));
        if (out[crossKey(from)] >= 0 || !allowed(from, m, to, idea)) continue;
        out[crossKey(from)] = d;
        next.push(from);
      }
    layer = next;
  }
  return [idea, out];
})) as Record<DrillIdea, Int8Array>;
/** Their shortest way, no side twice, also with the opposite one between, where that can be. */
function without(start: CrossState, idea: DrillIdea): number[] {
  const left = lengths[idea];
  const go = (s: CrossState, last: number, strict: boolean): number[] | null => {
    if (isCrossDone(s)) return [];
    for (let m = 0; m < 18; m++) {
      if (strict && last >= 0 && (faceOf(m) === last || faceOf(m) === last - 3)) continue;
      const to = turn(s, m);
      if (left[crossKey(to)] !== left[crossKey(s)] - 1 || !allowed(s, m, to, idea)) continue;
      const rest = go(to, faceOf(m), strict);
      if (rest) return [m, ...rest];
    }
    return null;
  };
  return go(start, -1, true) ?? go(start, -1, false)!;
}

function tried(type: TrainerType, help: DrillHelp | null, s: CrossState, own: number[], i: number): TrainerAttempt {
  const { state } = shortScramble(solvedState(), W, 0, { cross: s, random: seededRandom(i + 1) });
  const moves = physicalMoves(own, W).map((move, k) => ({ move, timestamp: k * 200, relativeMs: k * 200, phase: "active" as const }));
  const a = {
    id: `${i}`, endedAt: i + 1, type, face: "U", slot: undefined, targetLength: dist(s), scramble: "", timeMs: 1000, moves, moveCount: own.length, optimalLength: dist(s), overhead: own.length - dist(s),
    trainMode: "plan", difficulty: "auto", caseState: encodeState(state as State)!, frameId: W.id, longestPauseMs: 3000, isDNF: false,
  } as TrainerAttempt;
  if (help) a.idea = drillRecord(a, DRILL_OF[type]!, help);
  a.passed = passes(a, DEFAULT_PASS_MARK);
  return a;
}

/** Practises until done or `most` tries; where it got to. */
function practise(type: "cross-along" | "cross-bottom", way: (s: CrossState) => number[], most: number, seed: number) {
  const random = seededRandom(seed);
  const steps = stepsFor(type, trainerById(type)!.levels!, "plan");
  let index = 0;
  let since = 0;
  const list: TrainerAttempt[] = [];
  for (let i = 0; i < most; i++) {
    const help = steps[index].help!;
    const s = drawDrill(DRILL_OF[type]!, help, steps[index].length ?? (random() < 0.7 ? 6 : 7), random);
    list.push(tried(type, help, s, way(s), i));
    const change = stepChange(stepResults(list, { type, variant: "", virtual: false, trainMode: "plan" }, { ...steps[index], since }, DEFAULT_PASS_MARK));
    if (change && !steps[index + change] && change > 0) return { done: true, tries: i + 1, index, list };
    if (change && steps[index + change]) {
      index += change;
      since = i + 1;
    }
  }
  return { done: false, tries: most, index, list };
}

describe("made-up solvers", () => {
  for (const type of ["cross-along", "cross-bottom"] as const) {
    const idea = DRILL_OF[type]!;
    test(`${type}: who never uses the idea does not get past the first step`, () => {
      const r = practise(type, (s) => without(s, idea), 60, 3);
      expect([r.done, r.index]).toEqual([false, 0]);
      expect(r.list.every((a) => a.idea!.needed && a.overhead > 0)).toBe(true);
      // (F then F2 is F' for the cube, and that may be the turn: now and then their only way)
      expect(r.list.filter((a) => a.passed).length).toBeLessThan(9);
    }, 60_000);
    test(`${type}: who has it is through in three times seven, though every turn stops`, () => {
      const r = practise(type, (s) => shortestWays(s)[0], 60, 4);
      expect([r.done, r.tries]).toEqual([true, 21]);
    }, 60_000);
  }

  test("crosses of all kinds, never with the idea: hardly ever 7 of 10", () => {
    const random = seededRandom(11);
    const results = Array.from({ length: 60 }, (_, i) => {
      const s = drawDrill("along", "none", random() < 0.7 ? 6 : 7, random);
      return tried("cross-along", "none", s, without(s, "along"), i).passed;
    });
    expect(results.filter(Boolean).length / 60).toBeLessThan(0.5);
  }, 60_000);

  test("known from one's own crosses, so it is left out", () => {
    const random = seededRandom(12);
    const own = (way: (s: CrossState, i: number) => number[], n = 30) => Array.from({ length: n }, (_, i) => { const s = byLength[6][Math.floor(random() * byLength[6].length)]; return tried("cross", null, s, way(s, i), i); });
    const [has, never] = [own((s) => shortestWays(s)[0], 40), own((s) => without(s, "bottom"), 40)];
    expect([ideaKnown(has, "along"), ideaKnown(has, "bottom"), ideaKnown(never, "bottom"), ideaKnown(has.slice(0, 8), "bottom")]).toEqual([true, true, false, null]);
    // Offered by itself: the first of the two that is missing, with its numbers; nothing to who has both, or before there is enough to go by.
    const bare = own((s) => without(s, "along"), 40);
    expect([missingIdea(has), missingIdea(never)?.idea, missingIdea(bare)?.idea, missingIdea(bare.slice(0, 8))]).toEqual([null, "bottom", "along", null]);
    expect(missingIdea(bare)!.text).toMatch(/^One turn for two edges: you found it in (none|\d) of the last 12 crosses that need it\.$/);
    // Practised through its last step: the other one, or nothing.
    const done = Array.from({ length: 8 }, (_, i) => { const s = drawDrill("along", "none", 6, random); return tried("cross-along", "none", s, shortestWays(s)[0], 100 + i); });
    expect(missingIdea([...bare, ...done])?.idea).not.toBe("along");
    expect([afterDrill("cross-along", has), afterDrill("cross-along", never), afterDrill("cross-along", []), afterDrill("cross-bottom", never)]).toEqual(["cross", "cross-bottom", "cross-bottom", "cross"]);
  }, 60_000);
});

describe("a try", () => {
  test("one turn more passes only with the idea, where the cross needs it", () => {
    const of = (overhead: number, needed: boolean, used?: string) => misses({ overhead, idea: { help: "told", needed, used } } as TrainerAttempt, DEFAULT_PASS_MARK);
    expect([of(1, true, "F"), of(1, true), of(1, false), of(2, true, "F"), of(0, true)]).toEqual([[], ["idea"], [], ["moves"], []]);
  });

  test("what is saved, what is said and what is shown", () => {
    const random = seededRandom(13);
    const long = Array.from({ length: 40 }, (_, i) => [drawDrill("along", "told", 6, random), i] as const).map(([s, i]) => [s, tried("cross-along", "told", s, without(s, "along"), i)] as const).find(([, a]) => a.overhead === 1)!;
    const [s, missed] = long;
    expect(misses(missed, DEFAULT_PASS_MARK)).toEqual(["idea"]);
    expect(verdict(missed, DEFAULT_PASS_MARK)).toEqual({ head: "Not passed", why: "It was one turn longer than needed, and no turn did two jobs.", passed: false });
    const { way, seen } = seenDrill(missed)!;
    expect(way.tokens).toHaveLength(6);
    expect(seen.text).toMatch(/^\S+ puts white-\w+ in and brings white-\w+ along\.$/);
    expect(seen.sides).toHaveLength(2);
    expect(seen.cue).toContain("lie");
    // The way, turned on the cube as held for it, solves the cross; the position shown is on it.
    const frame = way.frame ?? W;
    const held = reframe(shortScramble(solvedState(), W, 0, { cross: s, random: seededRandom(Number(missed.id) + 1) }).state, frame);
    expect(isCrossDone(readCross(applyMoves(held, way.tokens.join(" ")))!)).toBe(true);
    const at = way.tokens.indexOf(seen.text.split(" ")[0]);
    expect(at).toBeGreaterThanOrEqual(0);

    const good = tried("cross-along", "told", s, shortestWays(s)[0], 99);
    expect(verdict(good, DEFAULT_PASS_MARK)).toEqual({ head: "Passed", why: `The shortest way. ${good.idea!.used} did two jobs.`, passed: true });
    expect(TOKENS).toContain(good.idea!.used!);
  }, 60_000);

  test("the steps are told apart though two have the same length", () => {
    const steps = stepsFor("cross-along", { min: 6, max: 7 }, "plan");
    expect(steps.map((s) => stepIndex(steps, s))).toEqual([0, 1, 2]);
  });
});
