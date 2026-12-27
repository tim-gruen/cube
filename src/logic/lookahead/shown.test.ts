/** Showing the next pair with the cube, tried on made-up solvers: who had it, who had not, and which slot it is that they lose. */

import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { FRAMES, applyMove, applyMoves, checks, decodeState, parseAlg, unreframe } from "@wodzik/cubecore/core";
import { SCRAMBLE_PRESETS, randomState } from "@wodzik/cubecore/solve";
import { type F2lOptions, syntheticF2ls } from "../../testing/syntheticF2l";
import { rng } from "../../testing/syntheticHistory";
import type { TrainerAttempt } from "../../types/trainer";
import { patterns } from "../f2lPatterns/patterns";
import { statementText } from "../f2lPatterns/words";
import { readF2l } from "../f2lPatterns/read";
import { rawOfAttempt, rowOf } from "../f2lPatterns/rows";
import { slotContents } from "../insights/pairMistakes";
import { frameForBottom } from "../trainerCatalog";
import { judgeFree, ownTurnMs } from "./free";
import { LIFTS, UNUSED, evidence, hadOf, neverShows, withoutShowing } from "./shown";
import { TRIES, nextStep } from "./steps";
import type { PairSlot } from "./turns";
import { crossTurns, wayOut } from "./wayOut";
import { hadText, prompt } from "./words";

setDefaultTimeout(120_000);
const frame = frameForBottom("U");
const F2L = (seed: number) => randomState({ solved: SCRAMBLE_PRESETS.f2l.solved, random: rng(seed).next });
const physical = (t: string) => frame.face[t[0] as "R"] + t.slice(1);
const back = (t: string) => (t.endsWith("'") ? t[0] : `${t}'`);

describe("the sign", () => {
  test("each of the eight lifts the slot it stands for, and only that one of its side", () => {
    const solved = F2L(1);
    // what is in the slot's corner place comes up, into the top layer
    for (const [turn, slot] of Object.entries(LIFTS)) {
      const inIt = slotContents(solved)[slot].corner;
      const after = applyMove(solved, parseAlg(turn)[0]);
      const still = checks.SLOTS.filter((s) => slotContents(after)[s].corner === inIt);
      if (inIt) expect(still).toEqual([]);
    }
    expect(new Set(Object.values(LIFTS)).size).toBe(4);
    // on a cube with every pair in: the lifted corner is the slot's own
    const done = applyMoves(solved, "U U'");
    let v = done;
    for (let had = checks.solvedPairs(v); had.length < 4; had = checks.solvedPairs(v)) v = applyMoves(v, wayOut(v, had)!.tokens.join(" "));
    for (const [turn, slot] of Object.entries(LIFTS)) {
      const c = slotContents(applyMove(v, parseAlg(turn)[0]));
      // the other slot of that side got the corner of this layer's turn; the lifted one is nowhere below
      expect(checks.SLOTS.some((s) => c[s].corner === slot)).toBe(false);
    }
  });
  test("taken out of the turns, wherever the hands hold it, only between pairs", () => {
    const start = F2L(2);
    const s0 = decodeState(syntheticF2ls({ tries: 1, seed: 5 })[0].attempt.caseState!)!;
    expect(start).toBeDefined();
    const run = (alg: string, gap = 150) => withoutShowing(alg.split(" ").map((t, i) => ({ move: physical(t), relativeMs: i * gap })), s0, frame);
    expect(run("R R' U R U'").shown).toEqual([{ at: 0, slot: "FR", ms: 150 }]);
    expect(run("R R' U R U'").moves).toHaveLength(3);
    expect(run("F' F L L' U").shown.map((s) => s.slot)).toEqual(["FR", "BL"]);
    // after a turn of the top as well; not inside a pair, not when it is slow
    expect(run("U R' R U").shown).toMatchObject([{ at: 1, slot: "BR" }]);
    expect(run("R U R' R U'").shown).toEqual([]);
    expect(run("R R' U", 1600).shown).toEqual([]);
    // too slow, and once more: now it is one
    const slow = ["R", "R'", "R", "R'", "U"].map((t, i) => ({ move: physical(t), relativeMs: [0, 1600, 2500, 2700, 4000][i] }));
    expect(withoutShowing(slow, s0, frame).shown).toEqual([{ at: 2, slot: "FR", ms: 2700 }]);
    // half a lift is still a turn
    expect(run("U R").moves).toHaveLength(2);
  });
  test("a slot that is done, lifted by mistake, is no showing and no turn, and the right one after it counts", () => {
    let v = F2L(3);
    if (!checks.solvedPairs(v).length) v = applyMoves(v, wayOut(v, [])!.tokens.join(" "));
    const [done] = checks.solvedPairs(v) as PairSlot[];
    const free = checks.SLOTS.filter((s) => !checks.pairSolved(v, s));
    for (const [wrong] of Object.entries(LIFTS).filter(([, s]) => s === done))
      for (const [right, slot] of Object.entries(LIFTS).filter(([, s]) => free.includes(s))) {
        const s = withoutShowing([wrong, back(wrong), right, back(right), "U"].map((t, i) => ({ move: physical(t), relativeMs: i * 200 })), unreframe(v, frame), frame);
        expect(s.shown).toEqual([{ at: 0, slot, ms: 600 }]);
        expect(s.kept).toEqual([4]);
      }
  });
  test("every slot, by both its sides, right before a solution that begins with the same side either way", () => {
    const s0 = decodeState(syntheticF2ls({ tries: 1, seed: 5 })[0].attempt.caseState!)!;
    for (const [lift, slot] of Object.entries(LIFTS))
      for (const first of [lift, back(lift)]) {
        const own = [first, "U", back(first)];
        const s = withoutShowing([lift, back(lift), ...own].map((t, i) => ({ move: physical(t), relativeMs: i * 150 })), s0, frame);
        expect(s.shown.map((x) => x.slot)).toEqual([slot]);
        expect(crossTurns(frame, s.moves)).toEqual(own);
      }
  });
  test("nobody shows by accident: F2Ls without it, also with turns taken back, hold hardly any", () => {
    let n = 0;
    for (const { attempt } of syntheticF2ls({ tries: 80, miss: 0.3, seed: 6 })) n += withoutShowing(attempt.moves, decodeState(attempt.caseState!)!, FRAMES[attempt.frameId!]).shown.length;
    expect(n).toBeLessThan(3);
  });
  test("tried against two others: how often the pieces to be kept in sight move", () => {
    /** Pieces of the pair to remember that are away from their place in the middle of the sign. */
    const moved = { lift: 0, bottom: 0 };
    let turns = 0;
    let n = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const v = F2L(seed);
      const open = checks.SLOTS.filter((s) => !checks.pairSolved(v, s));
      const slot = open[seed % open.length];
      const touched = (alg: string) => {
        // a piece moved when a sticker of its place changed
        const c = [slotContents(v), slotContents(applyMoves(v, alg))];
        const at = (x: (typeof c)[0], k: "corner" | "edge") => checks.SLOTS.find((s) => x[s][k] === slot) ?? "top";
        return (["corner", "edge"] as const).some((k) => at(c[0], k) !== at(c[1], k));
      };
      const lift = Object.entries(LIFTS).find(([t, s]) => s === slot && "RL".includes(t[0]))![0];
      if (touched(lift)) moved.lift++;
      if (touched("D")) moved.bottom++;
      turns += slot[0] === "B" ? 4 : 2;
      n++;
    }
    // the bottom moves less, but needs a code: right or left, once or twice, three turns on average instead of two
    expect(moved.bottom).toBeLessThanOrEqual(moved.lift);
    expect(turns / n).toBeGreaterThan(2.5);
  });
});

/** Shows the pair after each; `lose` decides whether that one is not had. */
function solver(o: F2lOptions & { lose: (slot: PairSlot, r: () => number) => boolean }) {
  const r = rng((o.seed ?? 1) + 900);
  return syntheticF2ls({ miss: 0, ...o }).map(({ attempt }) => {
    const f = FRAMES[attempt.frameId!];
    const start = decodeState(attempt.caseState!)!;
    const { turns, pairs } = readF2l({ start, frame: f, moves: attempt.moves, beat: 500 });
    const out: typeof attempt.moves = [];
    const truth: { slot: PairSlot; had: boolean }[] = [];
    let extra = 0;
    let lost = false;
    pairs.forEach((p, k) => {
      const from = turns[p.first].last - turns[p.first].quarters + 1;
      const next = pairs[k + 1]?.slots[0] as PairSlot | undefined;
      const at = attempt.moves[from].relativeMs;
      extra += k ? 2500 : 0;
      if (next && k < 2) {
        const lift = Object.entries(LIFTS).find(([, s]) => s === next)![0];
        [lift, back(lift)].forEach((t, i) => out.push({ ...attempt.moves[0], move: f.face[t[0] as "R"] + t.slice(1), relativeMs: at + extra + i * 150 }));
        extra += 600;
      } else if (k === 3 && !lost) extra -= 2500;
      if (lost && k < 2) extra += 2500;
      if (next) truth.push({ slot: next, had: !(lost = o.lose(next, r.next)) });
      attempt.moves.slice(from, turns[p.last].last + 1).forEach((m) => out.push({ ...m, relativeMs: m.relativeMs + extra }));
    });
    const s = withoutShowing(out, start, f);
    const off = s.moves[0].relativeMs;
    const moves = s.moves.map((m) => ({ ...m, relativeMs: m.relativeMs - off }));
    const shown = s.shown.map((x) => ({ ...x, ms: x.ms - off }));
    const a: TrainerAttempt = { ...attempt, moves, shown, step: "find", pace: undefined };
    const input = { step: "find" as const, start, frame: f, moves };
    const ownMs = ownTurnMs(input);
    const es = evidence({ ...readF2l({ ...input, beat: ownMs }), shown, ownMs });
    return { a, attempt, truth, es, verdict: judgeFree(input), pairs };
  });
}

describe("what it proves", () => {
  test("the turns are the same as without it, and so is the verdict", () => {
    for (const t of solver({ tries: 25, seed: 3, lose: () => false })) {
      expect(t.a.moves.map((m) => m.move)).toEqual(t.attempt.moves.map((m) => m.move));
      if (t.pairs.length === 4) expect(t.verdict.inside).toEqual([]);
    }
  });
  test("who always has it: said so; who never has it: found out where only turning was left", () => {
    const always = solver({ tries: 30, seed: 4, lose: () => false }).flatMap((t) => t.es);
    expect(always.length).toBeGreaterThan(75);
    expect(hadOf(always).had / always.length).toBeGreaterThan(0.97);
    const never = solver({ tries: 30, seed: 4, lose: () => true }).flatMap((t) => t.es);
    // the second pair and the last; before the third nothing separates looking again from looking on
    for (const pair of [2, 4]) expect(never.filter((e) => e.pair === pair && !e.had).length / never.filter((e) => e.pair === pair).length).toBeGreaterThan(0.9);
  });
  test("the step up: who has it goes on, who has to search again every second time stays", () => {
    const days = (lose: number, seed: number) =>
      solver({ tries: 2 * TRIES, seed, lose: (_, x) => x() < lose }).map((t, i) => ({ at: Date.UTC(2026, 10, 2 + Math.floor(i / TRIES), 12, i), passed: true, had: t.es.length ? hadOf(t.es) : undefined }));
    const up = (lose: number) => [1, 2, 3, 4, 5, 6, 7, 8].filter((seed) => nextStep("find", days(lose, seed)).why === "up").length;
    expect(up(0.05)).toBeGreaterThanOrEqual(7);
    expect(up(0.5)).toBeLessThanOrEqual(1);
  });
  test("asked for two sets long and never done: not asked for any more", () => {
    const no = Array.from({ length: UNUSED }, () => ({ shown: [] as unknown[] }));
    expect(neverShows(no)).toBe(true);
    expect(neverShows(no.slice(1))).toBe(false);
    // once is enough to go on; tries in which it was not asked for say nothing
    expect(neverShows([...no.slice(1), { shown: [1] }])).toBe(false);
    expect(neverShows([...no.slice(1), {}, {}])).toBe(false);
    expect(neverShows([{}, ...no])).toBe(true);
  });
  test("another pair taken, help asked for: not had", () => {
    const t = solver({ tries: 1, seed: 8, lose: () => false })[0];
    const f = FRAMES[t.a.frameId!];
    const input = { start: decodeState(t.a.caseState!)!, frame: f, moves: t.a.moves };
    const read = readF2l({ ...input, beat: 500 });
    const order = read.pairs.map((p) => p.slots[0]);
    const es = evidence({ ...read, ownMs: 500, shown: [{ at: 0, slot: order[2], ms: -400 }] });
    expect(es[0]).toMatchObject({ slot: order[2], had: false, why: "other", took: order[1] });
    expect(hadText(es, f)).toMatch(/^You had the next pair \d of 2 times\. You showed [a-z]+-[a-z]+, then took [a-z]+-[a-z]+\.$/);
    const asked = evidence({ ...read, ownMs: 500, shown: t.a.shown!, askedAt: [read.turns[read.pairs[0].last].last + 1] });
    expect(asked[0]).toMatchObject({ had: false, why: "asked" });
    // the pair that is turned anyway says nothing about looking
    expect(evidence({ ...read, ownMs: 500, shown: [{ at: 0, slot: order[0], ms: -400 }] }).map((e) => e.pair)).toEqual([4]);
    expect(evidence({ ...read, ownMs: 500, shown: [] })).toEqual([]);
  });
  test("nobody is told they did not have a pair when they may have", () => {
    const t = solver({ tries: 1, seed: 8, lose: () => false })[0];
    const input = { start: decodeState(t.a.caseState!)!, frame: FRAMES[t.a.frameId!], moves: t.a.moves };
    const read = readF2l({ ...input, beat: 500 });
    const order = read.pairs.map((p) => p.slots[0]);
    const end = (k: number) => (k < 0 ? 0 : read.turns[read.pairs[k].last].last + 1);
    /** Pair k begins so long after the one before it. */
    const paused = (waits: number[]) => {
      const turns = read.turns.map((x) => ({ ...x }));
      let more = 0;
      read.pairs.forEach((p, k) => {
        if (k) more += waits[k] - (read.turns[p.first].from - read.turns[p.first - 1].to);
        for (let i = p.first; i <= p.last; i++) for (const e of ["from", "to"] as const) turns[i][e] += more;
      });
      return turns;
    };
    const turns = paused([0, 4000, 4000, 700]);
    const ended = (k: number) => turns[read.pairs[k].last].to;
    const es = (shown: { at: number; slot: PairSlot; ms: number }[], ts = turns) => evidence({ ...read, turns: ts, shown, ownMs: 400 });
    // corrected: the second was shown, then another one, and the second went in
    expect(es([{ at: 0, slot: order[1], ms: -900 }, { at: 0, slot: order[2], ms: -400 }]).filter((e) => e.pair === 2)).toEqual([]);
    // the other way round the last word is true
    expect(es([{ at: 0, slot: order[2], ms: -900 }, { at: 0, slot: order[1], ms: -400 }])[0]).toMatchObject({ pair: 2, had: true });
    // the pair that is next shown again, and then looking for the one after it: that is what is asked for
    expect(es([{ at: 0, slot: order[1], ms: -400 }, { at: end(0), slot: order[1], ms: ended(0) + 600 }])[0]).toMatchObject({ pair: 2, had: true });
    // shown the third, and a moment to see how the second goes
    expect(es([{ at: 0, slot: order[1], ms: -400 }, { at: end(0), slot: order[2], ms: ended(0) + 2300 }])[0]).toMatchObject({ pair: 2, had: true });
    expect(es([{ at: 0, slot: order[1], ms: -400 }, { at: end(0), slot: order[2], ms: ended(0) + 1300 }])[0]).toMatchObject({ pair: 2, had: false, why: "again" });
    // the last one is lifted only after a long look: looked for again, however fast it went then
    const late = paused([0, 4000, 4000, 4000]);
    const lastIn = late[read.pairs[2].last].to;
    expect(es([{ at: 0, slot: order[1], ms: -400 }, { at: end(2), slot: order[3], ms: lastIn + 3700 }], late).at(-1)).toMatchObject({ pair: 4, had: false, why: "again" });
    expect(es([{ at: 0, slot: order[1], ms: -400 }, { at: end(2), slot: order[3], ms: lastIn + 700 }], late).at(-1)).toMatchObject({ pair: 4, had: true });
  });
  const rows = (o: Parameters<typeof solver>[0]) => solver(o).flatMap(({ a }) => { const raw = rawOfAttempt(a); return (raw && rowOf(raw)) ?? []; });
  test("the patterns: the slot that is lost is named, and that it was shown", () => {
    let named = 0;
    for (const seed of [1, 2, 3, 4]) {
      const r = patterns(rows({ tries: 40, seed, lose: (s, x) => x() < (s === "BL" ? 0.8 : 0.08) }));
      const h = r.statements.find((s) => s.type === "habit" && s.habit.kind === "slot" && s.habit.slot === "BL");
      if (h?.type === "habit") {
        named++;
        expect(h.habit.shown!.n).toBeGreaterThanOrEqual(8);
        expect(statementText(h).counts).toMatch(/ Shown before its turn, you did not have it \w+( times)? in \d+\./);
      }
    }
    expect(named).toBeGreaterThanOrEqual(3);
  });
  test("no weak slot: none is named; a try without showing stays out", () => {
    for (const seed of [5, 6, 7]) expect(patterns(rows({ tries: 40, seed, lose: (_, x) => x() < 0.25 })).statements.filter((s) => s.type === "habit" && s.habit.kind === "slot")).toEqual([]);
    const { a } = solver({ tries: 1, seed: 1, lose: () => false })[0];
    expect(rawOfAttempt({ ...a, shown: undefined })).toBeNull();
    expect(rowOf(rawOfAttempt(a)!)!.pace).toBeNull();
  });
  test("what stands there is short, how it is done only until it has been", () => {
    expect(prompt("find", null, true, true)!.line).toBe("Lift the slot of the second one and put it back. Front right is R R'. Then turn.");
    expect(prompt("find", 1, true)!.line).toBe("Show it, then turn.");
    expect(prompt("find", null, true)!.line).toBe("Show the second one, then turn.");
    expect(prompt("find", 1, true, true)!.line).toStartWith("Lift the slot of the later one");
    expect(crossTurns(frame, [{ move: physical("R'") }])).toEqual(["R'"]);
  });
});
