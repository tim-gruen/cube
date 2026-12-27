/** The ladder of the lookahead drill, tried on made-up solvers whose weakness is known. */

import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { FRAMES, type State, applyMove, applyMoves, checks, decodeState, formatAlg, invert, parseAlg, solvedState, view } from "@wodzik/cubecore/core";
import { SCRAMBLE_PRESETS, randomState } from "@wodzik/cubecore/solve";
import { type F2lOptions, type LostWay, syntheticF2ls } from "../../testing/syntheticF2l";
import { rng } from "../../testing/syntheticHistory";
import type { TrainerAttempt } from "../../types/trainer";
import { patterns } from "../f2lPatterns/patterns";
import { frameForBottom } from "../trainerCatalog";
import { withoutAsking } from "./asked";
import { judgeFree, ownTurnMs } from "./free";
import { judge } from "./judge";
import { type Miss, missOf, nextText, rowOfTry, showsHow } from "./next";
import { type DayTry, GOOD, STEPS, STOP_AFTER, type Step, TRIES, lostBadly, nextStep } from "./steps";
import { filledAt, viewsOf } from "./turns";
import { INSIDE } from "../practice/howTo";
import { heldSlot } from "../f2lPatterns/held";
import { rawOfAttempt } from "../f2lPatterns/rows";
import { readF2l } from "../f2lPatterns/read";
import { insideStop } from "./insideStop";
import { withNext } from "./shown";
import { askedOf, fact, headline, lineParts, moveText } from "./words";
import { advance, standing, wayOut } from "./wayOut";

const DAY = 86_400_000;
const NOON = Date.UTC(2026, 10, 2, 12);

setDefaultTimeout(120_000);

describe("moving between the steps", () => {
  const day = (d: number, passed: number, of = TRIES) => Array.from({ length: of }, (_, i) => ({ at: NOON + d * DAY + i * 60_000, passed: i < passed }));
  test("up: six of eight, on two days", () => {
    expect(nextStep("find", day(0, 6))).toEqual({ step: "find", why: null, first: true });
    expect(nextStep("find", [...day(0, 6), ...day(1, 6)])).toMatchObject({ step: "two", why: "up" });
    // a middling day between does no harm, a poor one does
    expect(nextStep("two", [...day(0, 7), ...day(1, 5), ...day(4, 6)]).step).toBe("beat");
    expect(nextStep("two", [...day(0, 7), ...day(1, 3), ...day(4, 6)])).toMatchObject({ step: "two", first: true });
  });
  test("down: under half; to the beat only on two days in a row", () => {
    expect(nextStep("two", day(0, 3))).toMatchObject({ step: "find", why: "down" });
    expect(nextStep("two", day(0, 4)).why).toBeNull();
    expect(nextStep("beat", day(0, 3)).why).toBeNull();
    expect(nextStep("beat", [...day(0, 3), ...day(1, 2)])).toMatchObject({ step: "two", why: "down" });
    expect(nextStep("find", day(0, 0))).toEqual({ step: "find", why: null, first: false });
  });
  test("too few tries on a day say nothing, the newest eight count", () => {
    expect(nextStep("two", day(0, 0, 7)).why).toBeNull();
    // two bad ones to warm up with, then eight good ones
    expect(nextStep("find", [...day(0, 0, 2), ...day(0, 8).map((t) => ({ ...t, at: t.at + 3600_000 }))]).first).toBe(true);
    expect(nextStep("find", []).step).toBe("find");
  });
  test("solvers of known skill end up where they belong", () => {
    /** Share of solvers at each step after `days` of eight tries, for a chance to pass each step. */
    const after = (chance: Record<Step, number>, from: Step, days: number) => {
      const at: Record<Step, number> = { find: 0, two: 0, beat: 0 };
      for (let k = 0; k < 400; k++) {
        const r = rng(1000 + k);
        let step = from;
        let tries: { at: number; passed: boolean }[] = [];
        for (let d = 0; d < days; d++) {
          for (let i = 0; i < TRIES; i++) tries.push({ at: NOON + d * DAY + i * 60_000, passed: r.next() < chance[step] });
          const m = nextStep(step, tries);
          if (m.step !== step) [step, tries] = [m.step, []];
        }
        at[step]++;
      }
      return STEPS.map((s) => at[s] / 400);
    };
    // can do it: through both steps within ten days
    expect(after({ find: 0.9, two: 0.9, beat: 0.7 }, "find", 10)[2]).toBeGreaterThan(0.95);
    // cannot do two in one go: is not carried to the beat by luck
    expect(after({ find: 0.85, two: 0.35, beat: 0.7 }, "find", 14)[2]).toBeLessThan(0.05);
    // at the beat, which passes seven in ten by design: stays there for four weeks
    expect(after({ find: 0.9, two: 0.8, beat: 0.7 }, "beat", 28)[2]).toBeGreaterThan(0.95);
  });
  test("where pairs were shown, a good day also had them; who never shows is judged as before", () => {
    const shown = (d: number, had: number, passed = 8, n = 3) => day(d, passed).map((t, i) => ({ ...t, had: { had: i < had ? n : 0, n } }));
    expect(nextStep("find", [...shown(0, 7), ...shown(1, 7)])).toMatchObject({ step: "two", why: "up" });
    expect(nextStep("find", [...shown(0, 7), ...shown(1, 6)])).toEqual({ step: "find", why: null, first: false, notHad: true });
    expect(moveText("find", nextStep("find", shown(0, 4)))).toBe("Have it 4 times in 5, then comes two pairs in one go.");
    // a day like that is not a poor one: the good one before it still counts
    expect(nextStep("find", [...shown(0, 7), ...shown(1, 4), ...shown(2, 7)]).why).toBe("up");
    // shown once or twice: too little to hold anybody back
    expect(nextStep("find", [...day(0, 6), ...day(1, 6).map((t, i) => (i < 2 ? { ...t, had: { had: 0, n: 3 } } : t))]).why).toBe("up");
    /** Share that has moved up within so many days, all tries passed; `seen`: how often not having it shows at all. */
    const up = (has: number, days: number, seen = 1) => {
      let n = 0;
      for (let k = 0; k < 400; k++) {
        const r = rng(5000 + k);
        const tries: DayTry[] = [];
        for (let d = 0; d < days; d++) {
          for (const t of day(d, 8)) tries.push({ ...t, had: { had: [0, 1, 2].filter(() => r.next() < has || r.next() > seen).length, n: 3 } });
          if (nextStep("find", tries).why === "up") {
            n++;
            break;
          }
        }
      }
      return n / 400;
    };
    expect(up(0.9, 4)).toBeGreaterThan(0.95);
    expect(up(0.8, 14)).toBeGreaterThan(0.95);
    expect(up(0.5, 14)).toBeLessThan(0.02);
    // one of the three in an F2L can be searched for again unseen
    expect(up(0.5, 14, 2 / 3)).toBeLessThan(0.25);
    expect(up(0.33, 14, 2 / 3)).toBeLessThan(0.02);
  });
  test("a set that is being lost badly stops after four in a row", () => {
    const of = (s: string) => lostBadly([...s].map((c) => ({ passed: c === "+" })));
    expect(["---", "+---", "-+---"].some(of)).toBe(false);
    expect(["----", "++----"].every(of)).toBe(true);
    // who passes seven in ten hardly ever sees it within a set
    const r = rng(5);
    const seen = Array.from({ length: 2000 }, () => {
      const set: { passed: boolean }[] = [];
      while (set.length < 10 && !lostBadly(set)) set.push({ passed: r.next() < 0.7 });
      return lostBadly(set);
    });
    expect(seen.filter(Boolean).length / 2000).toBeLessThan(0.05);
    expect(STOP_AFTER).toBeLessThan(GOOD);
  });
});

/** A made-up solver's tries of a step: `pauseMs` of looking before each pair that is free to be looked for. */
function tries(step: "find" | "two", o: F2lOptions, pauseMs = 3000) {
  return syntheticF2ls({ gyro: true, ...o }).map(({ attempt, missed }) => {
    const frame = FRAMES[attempt.frameId!];
    const start = decodeState(attempt.caseState!)!;
    // looking is free between pairs (step two: only before the third)
    const ends = [...filledAt(viewsOf(start, frame, attempt.moves)).values()].sort((a, b) => a - b);
    const free = step === "find" ? ends.slice(0, 3) : [ends[1]];
    const moves = attempt.moves.map((m, i) => ({ ...m, relativeMs: m.relativeMs + pauseMs * free.filter((n) => n <= i).length }));
    const a: TrainerAttempt = { ...attempt, moves, step, pace: undefined };
    const input = { step, start, frame, moves };
    return { a, missed, input, v: judgeFree(input) };
  });
}
const share = <T>(xs: readonly T[], is: (x: T) => boolean) => xs.filter(is).length / xs.length;

describe("the steps without a beat", () => {
  test("looking between pairs is free, at any speed of turning", () => {
    for (const step of ["find", "two"] as const)
      for (const pace of [60, 120, 240]) {
        const made = tries(step, { tries: 15, miss: 0, pace, seed: pace });
        expect(share(made, (t) => t.v.passed)).toBeGreaterThan(0.9); // (a pair taken out for a moment by the next one: the made-up solver looks one pair late)
        // … and it is not counted as time
        for (const t of made.filter((x) => x.v.passed)) expect(t.v.timeMs).toBeLessThan(t.input.moves.at(-1)!.relativeMs - 2500);
      }
  });
  test("two in one go: a stop before the second or the last pair fails it, one before the third does not", () => {
    const made = tries("two", { tries: 80, miss: 0.35, lostWay: { stop: 1 }, pace: 100, seed: 3 });
    const judged = made.filter((t) => t.missed.some((m) => m.pair % 2 === 0));
    const free = made.filter((t) => t.missed.length && t.missed.every((m) => m.pair === 3));
    expect(judged.length).toBeGreaterThan(20);
    expect(free.length).toBeGreaterThan(5);
    expect(share(judged, (t) => t.v.why === "stop" && t.missed.some((m) => m.pair === t.v.worst!.pair))).toBeGreaterThan(0.9);
    expect(share(free, (t) => t.v.passed)).toBeGreaterThan(0.9);
  });
  test("find first: turns for nothing fail it, whatever the pauses", () => {
    for (const way of ["to-and-fro", "undone", "detour"] as LostWay[]) {
      const made = tries("find", { tries: 40, miss: 0.5, lostWay: { [way]: 1 }, seed: 7 }).filter((t) => t.missed.length);
      expect(share(made, (t) => t.v.why === "lost")).toBeGreaterThan(0.8);
    }
  });
  test("find first: a stop inside a pair fails it; after a turn of the top it was turned to look", () => {
    const [t] = tries("find", { tries: 1, miss: 0, seed: 11 });
    const stopAfter = (i: number) => judgeFree({ ...t.input, moves: t.input.moves.map((m, k) => ({ ...m, relativeMs: m.relativeMs + (k > i ? 1500 : 0) })) });
    const seen = new Set<string>();
    for (let i = 0; i < t.input.moves.length - 1; i++) {
      const s = standing(t.input.start, t.input.frame, t.input.moves.slice(0, i + 1));
      const [m, next] = [t.input.moves[i], t.input.moves[i + 1]];
      // the middle of a half turn is no place to stop, and after a pair it is free
      if (m.move === next.move) continue;
      const v = stopAfter(i);
      if (s.justIn) expect(v.passed).toBe(true);
      else {
        expect(v.why).toBe("inside");
        seen.add(missOf(v, "find")!);
        expect(fact(v)).toMatch(/\d\.\d.s (for [a-z]+-[a-z]+|in the (first|second|third|last) pair, [a-z]+-[a-z]+)\.$/);
      }
    }
    expect(seen.has("inside")).toBe(true);
  });
  test("a stop inside a pair is answered with that pair, never with the next one", () => {
    const why: Record<string, number> = {};
    for (const t of tries("find", { tries: 12, miss: 0, seed: 31 })) {
      const raw = (moves: typeof t.input.moves) => rawOfAttempt({ ...t.a, moves, pace: 60_000 / ownTurnMs(t.input) })!;
      for (let i = 0; i < t.input.moves.length - 1; i += 3) {
        const moves = t.input.moves.map((m, k) => ({ ...m, relativeMs: m.relativeMs + (k > i ? 1500 : 0) }));
        const v = judgeFree({ ...t.input, moves });
        if (missOf(v, "find") !== "inside") continue;
        const at = v.inside.reduce((a, x) => (x.waitMs > a.waitMs ? x : a));
        const s = insideStop(raw(moves), { pair: at.pair, ms: at.waitMs })!;
        expect(s.pair).toBe(at.pair);
        expect(fact(v)).toContain(s.colours);
        expect(s.next).not.toMatch(/next|corner|look/);
        why[String(s.why)] = (why[String(s.why)] ?? 0) + 1;
        expect(nextText({ verdict: v, step: "find", row: null, statements: [], misses: [], inside: s })).toBe(s.next);
        // the case is known to stop them: that goes first
        const id = readF2l({ ...t.input, moves, beat: 500 }).pairs.find((p) => p.n === at.pair)!.good?.caseId;
        if (id) expect(insideStop(raw(moves), { pair: at.pair, ms: at.waitMs, halting: [id] })).toMatchObject({ why: "case", next: INSIDE.case(id) });
      }
    }
    expect(why.start).toBeGreaterThan(5);
    expect(why.end).toBeGreaterThan(5);
  });
  test("a shorter way is written for the front right, and does the pair", () => {
    // F2L 14 in 11 turns, at the back left
    const own = "U L U U L' U L U U L' U L U' L'";
    const frame = frameForBottom("D");
    const start = applyMoves(solvedState(), invert(parseAlg(own)));
    const raw = { id: "x", at: 0, src: "drill" as const, pace: 120, start, frame, moves: own.split(" ").map((move, i) => ({ move, relativeMs: i * 500 + (i > 6 ? 1500 : 0) })), crossMs: null, rotations: [], grip: () => null };
    const s = insideStop(raw, { ms: 1500 });
    if (s?.why === "way") {
      const [, used, n, alg] = s.next.match(/^It took (\d+) turns, (\d+) are enough\. With the pair at the front right: (.+)\.$/)!;
      expect(Number(used)).toBeGreaterThan(Number(n) + 1);
      expect(alg.split(" ")).toHaveLength(Number(n));
      const held = FRAMES.find((f) => f.face.D === "D" && heldSlot("BL", frame, f) === "FR")!;
      expect(s.colours).toMatch(/^[a-z]+-[a-z]+$/);
      expect(checks.f2lSolved(applyMoves(view(start, held), alg))).toBe(true);
    } else throw new Error(`no shorter way: ${JSON.stringify(s)}`);
  });
  test("the demo of the next pair is offered for a wait for it, and only for that", () => {
    expect((["stop", "change", "asked", "next", "peek"] as const).every(showsHow)).toBe(true);
    expect((["inside", "lost", "wrong", "slow", "turns", null] as const).some(showsHow)).toBe(false);
  });
  test("without the next pair a try is not passed while pairs are shown: two of three will do", () => {
    const v = tries("find", { tries: 1, miss: 0, seed: 11 })[0].v;
    const es = (had: number, n: number) => Array.from({ length: n }, (_, i) => ({ slot: "FR" as const, pair: i + 2, had: i < had, why: null, took: null }));
    expect([withNext(v, es(3, 3)), withNext(v, es(2, 3)), withNext(v, [])].every((x) => x.passed)).toBe(true);
    for (const x of [withNext(v, es(1, 3)), withNext(v, es(1, 2)), withNext(v, es(0, 1))]) {
      expect(x).toMatchObject({ passed: false, why: "next" });
      expect(nextText({ verdict: x, step: "find", row: null, statements: [], misses: [] })).toBe("Show one only when you see its corner and its edge.");
    }
    expect([askedOf("find", true), askedOf("find", false)]).toEqual(["The next pair found, and no stop inside this one", "No stop inside a pair and no turns for nothing"]);
  });
  test("the own speed is found under a hand's noise", () => {
    const [t] = tries("two", { tries: 1, miss: 0, pace: 120, seed: 2 });
    expect(ownTurnMs(t.input)).toBeGreaterThan(400);
    expect(ownTurnMs(t.input)).toBeLessThan(600);
  });
  test("drawn as a line: looking is a short gap, nothing runs backwards", () => {
    for (const step of ["find", "two"] as const)
      for (const t of tries(step, { tries: 15, miss: 0.4, seed: 21 })) {
        const parts = lineParts(t.v, ["a", "b"]);
        parts.forEach((p, i) => {
          expect(p.to).toBeGreaterThanOrEqual(p.from);
          if (i) expect(p.from).toBeCloseTo(parts[i - 1].to, 3);
        });
        expect(parts.at(-1)!.to).toBeLessThan(t.input.moves.at(-1)!.relativeMs - (step === "find" ? 5000 : 2000));
      }
  });
});

describe("asking for the pair", () => {
  const at = (s: string, gap = 200) => s.split(" ").map((move, i) => ({ move, timestamp: i * gap }));
  test("the four turns of the bottom are taken out, and only they", () => {
    const { moves, askedAt, raw } = withoutAsking(at("R U D D D D R'"), "D");
    expect(moves.map((m) => m.move).join(" ")).toBe("R U R'");
    expect(askedAt).toEqual([2]);
    expect([0, 1, 2, 3].map(raw)).toEqual([0, 1, 6, 7]);
    expect(withoutAsking(at("R D D D U"), "D").askedAt).toEqual([]);
    expect(withoutAsking(at("D D D' D' D"), "D").moves).toHaveLength(5);
    expect(withoutAsking(at("D D D D", 1000), "D").askedAt).toEqual([]);
    expect(withoutAsking(at("D D D D D D D D"), "D")).toMatchObject({ moves: [], askedAt: [0, 0] });
    expect(withoutAsking(at("U U U U"), "D").askedAt).toEqual([]);
  });
  test("a try with help is not passed, and names the pair", () => {
    const [t] = tries("find", { tries: 1, miss: 0, seed: 4 });
    const v = judgeFree({ ...t.input, askedAt: [0] });
    expect(v).toMatchObject({ passed: false, why: "asked", asked: [{ pair: 1 }] });
    expect(headline(v)).toBe("With help");
    expect(fact(v)).toMatch(/^You asked for [a-z]+-[a-z]+\.$/);
  });
});

describe("the way out", () => {
  const start = (seed: number): State => randomState({ solved: SCRAMBLE_PRESETS.f2l.solved, random: rng(seed).next });
  const FACES = ["R", "L", "F", "B", "U"];
  test("from anywhere in an F2L it leads to one pair more", () => {
    let slowest = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = rng(seed * 7);
      let v = start(seed);
      // a pair or two in, then lost: up to six turns of anything
      let had = checks.solvedPairs(v);
      for (let k = 0; k < seed % 3; k++) {
        const w = wayOut(v, had)!;
        v = applyMoves(v, w.tokens.join(" "));
        had = checks.solvedPairs(v);
      }
      const lost = Array.from({ length: Math.floor(r.next() * 7) }, () => FACES[Math.floor(r.next() * 5)] + ["", "'"][Math.floor(r.next() * 2)]);
      const now = lost.length ? applyMoves(v, lost.join(" ")) : v;
      const from = performance.now();
      const w = wayOut(now, had, null, lost.length ? formatAlg(invert(parseAlg(lost.join(" ")))).split(" ") : []);
      slowest = Math.max(slowest, performance.now() - from);
      if (checks.f2lSolved(now)) continue;
      expect(w).not.toBeNull();
      const end = applyMoves(now, w!.tokens.join(" "));
      expect(checks.crossSolved(end)).toBe(true);
      expect(had.every((s) => checks.pairSolved(end, s))).toBe(true);
      expect(checks.solvedPairs(end).length).toBeGreaterThan(had.length);
      expect(w!.tokens.length).toBeLessThanOrEqual(24);
    }
    // while the hands wait
    expect(slowest).toBeLessThan(1200);
  });
  test("it follows the turns: right ones make it shorter, a wrong one is taken back first", () => {
    const v = start(3);
    const w = wayOut(v, [])!;
    let left = w.tokens;
    let now = v;
    for (const t of w.tokens.flatMap((x) => (x.endsWith("2") ? [x[0], x[0]] : [x]))) {
      left = advance(left, t);
      now = applyMove(now, parseAlg(t)[0]);
    }
    expect(left).toEqual([]);
    expect(checks.pairSolved(now, w.slot)).toBe(true);
    const wrong = ["L", "R", "F"].find((f) => f !== w.tokens[0][0])!;
    expect(advance(w.tokens, wrong)).toEqual([`${wrong}'`, ...w.tokens]);
    expect(advance(advance(w.tokens, wrong), `${wrong}'`)).toEqual(w.tokens);
  });
  test("where a try stands", () => {
    const frame = frameForBottom("U");
    const { attempt } = syntheticF2ls({ tries: 1, miss: 0, seed: 9 })[0];
    const s = decodeState(attempt.caseState!)!;
    let pairs = 0;
    attempt.moves.forEach((_, i) => {
      const at = standing(s, frame, attempt.moves.slice(0, i + 1));
      if (at.justIn) pairs = at.had.length;
      expect(checks.crossSolved(at.undo.length ? applyMoves(at.v, at.undo.join(" ")) : at.v)).toBe(true);
    });
    expect(pairs).toBe(4);
    expect(view(s, frame)).toEqual(standing(s, frame, []).v);
  });
});

describe("the one sentence after a missed try", () => {
  const beatTries = (o: F2lOptions) =>
    syntheticF2ls(o).map(({ attempt, missed }) => {
      const v = judge({ start: decodeState(attempt.caseState!)!, frame: FRAMES[attempt.frameId!], moves: attempt.moves, pace: attempt.pace!, usualTurns: 40 });
      return { attempt, missed, v, row: rowOfTry(attempt, v, 0) };
    });
  /** What is said after each of the newest tries, with the patterns read up to then. */
  const said = (o: F2lOptions, last = 15) => {
    const all = beatTries(o);
    const misses = all.map((t) => missOf(t.v, "beat"));
    return all.slice(-last).map((t, k) => {
      const i = all.length - last + k;
      const statements = patterns(all.slice(0, i + 1).flatMap((x) => x.row ?? [])).statements;
      return { ...t, text: nextText({ verdict: t.v, step: "beat", row: t.row, statements, misses: misses.slice(0, i + 1).reverse() }) };
    });
  };
  test("nothing after a passed one, one sentence of at most two halves after the others", () => {
    for (const x of said({ tries: 40, miss: 0.25, seed: 31 })) {
      if (x.v.passed) expect(x.text).toBeNull();
      else expect(x.text).toMatch(/^[A-Z][^.]*\.$/);
    }
  });
  test("a weak slot is named, when it was that slot", () => {
    let named = 0;
    let stops = 0;
    for (const seed of [1, 2, 3]) {
      for (const x of said({ tries: 50, miss: 0.08, seed, lostWay: { stop: 1 }, plants: { slots: { BL: 0.55 } } })) {
        const mine = x.missed.some((m) => m.slot === "BL");
        const isNamed = /back left|at the back/.test(x.text ?? "");
        if (isNamed) expect(mine || x.row!.pairs.some((p) => p.held?.[0] === "B" && p.stop)).toBe(true);
        if (mine && x.v.why === "stop") {
          stops++;
          if (isNamed) named++;
        }
      }
    }
    expect(stops).toBeGreaterThan(10);
    expect(named / stops).toBeGreaterThan(0.6);
  });
  test("without a habit no slot is blamed", () => {
    let blamed = 0;
    let n = 0;
    for (const seed of [11, 12, 13])
      for (const x of said({ tries: 45, miss: 0.2, seed, lostWay: { stop: 1 } }, 8)) {
        n++;
        if (/pairs? (at the back |with .*|after .*)?often/i.test(x.text ?? "")) blamed++;
      }
    expect(blamed / n).toBeLessThan(0.1);
  });
  test("the same miss three times in ten is said to keep happening", () => {
    const [x] = said({ tries: 12, miss: 1, seed: 8, lostWay: { stop: 1 } }, 1);
    const text = (misses: (Miss | null)[]) => nextText({ verdict: x.v, step: "beat", row: x.row, statements: [], misses });
    expect(text(["stop", null, "stop", null])).toMatch(/^Do not watch the last three/);
    expect(text(["stop", null, "stop", "slow", "stop"])).toMatch(/^You keep stopping between pairs: do not/);
    expect(text(["stop", null, "stop", ...Array(8).fill(null), "stop"])).toMatch(/^Do not/);
  });
});
