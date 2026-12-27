import { expect, test } from "bun:test";
import "../../testSetup";
import { MORE_MS, isRound, keepRest, roundTurn } from "./roundTurn";
import { EASIER_FROM, drillOf, endText, leftInRound, lessonDue, nextBlock, roundNow, roundsOf, reachedText, spentMs, stepNow, warmUp } from "./session";
import { draftBlock, goalText, stepSpec } from "./plan";
import type { BlockSpec, SkillId, StoredBlock, StoredPlan } from "./types";

const MIN = 60_000;
const block = (x: Partial<StoredBlock>): StoredBlock => ({ id: "d", skill: "lookahead", part: "f2l_wait", title: "12 F2Ls", why: "", goal: "", target: 12, need: 8, minutes: 13, spec: { type: "lookahead" }, startedAt: null, done: 0, passed: 0, ...x });
const drill = block({});
const solves = block({ id: "s", skill: "solves:f2l_flow", title: "15 timed solves", target: 15, need: 11, spec: { type: "solves", mark: "f2l_flow", maxMs: 700 } });
const second = block({ id: "z", skill: "recog:pll", title: "25 PLLs to recognise", target: 25, minutes: 6, spec: { type: "recog", kind: "pll", bottom: "U", maxMs: 900 } });
const plan = (blocks: StoredBlock[], x: Partial<StoredPlan> = {}): StoredPlan => ({ day: "2026-12-27", minutes: 45, level: 12, blocks, ...x });
const did = (b: StoredBlock, passed: number, done = b.target): StoredBlock => ({ ...b, startedAt: 1, lastAt: 2, done, passed });

test("the order: warm-up, drill, solves, and the second drill only while there is time", () => {
  const warm = warmUp(plan([]));
  const p = plan([warm, drill, solves, second]);
  expect(nextBlock(p, 0)!.id).toBe(warm.id);
  expect(nextBlock(plan([did(warm, 3), drill, solves, second]), 3 * MIN)!.id).toBe("d");
  // what is under way comes first; of a drill and its solves the one whose share of the round is open
  const [plainSolves, going] = [{ ...solves, spec: { type: "solves", mark: "any", maxMs: 0 } } as StoredBlock, { ...drill, startedAt: 5, done: 3 }];
  expect(nextBlock(plan([warm, going, plainSolves]), 0)!.id).toBe("d");
  const late = plan([did(warm, 3), did(drill, 8), did(solves, 9), second]);
  expect(nextBlock(late, 40 * MIN)!.id).toBe("z");
  expect(nextBlock(late, 43 * MIN)).toBeNull();
  // the drill of the day is never dropped for time
  expect(nextBlock(plan([did(warm, 3), drill]), 90 * MIN)!.id).toBe("d");
});

test("a drill and its solves alternate in short rounds, and the counts alone say whose turn it is", () => {
  const [d, s] = [block({ target: 12 }), { ...solves, target: 15 }];
  const turns: string[] = [];
  for (let k = 0; k < 40; k++) {
    const now = roundNow([d, s]);
    if (!now) break;
    if (turns.at(-1)?.[0] !== now.id) turns.push(`${now.id}${leftInRound([d, s], now)}`);
    now.done++;
  }
  expect(turns).toEqual(["d4", "s5", "d4", "s5", "d4", "s5"]);
  // an algorithm is a step of its own in a solve too
  expect(roundsOf(plan([{ ...drill, skill: "drill:pll:T" }, { ...solves, spec: { type: "solves", mark: "any", maxMs: 0 } }]))).toBeNull();
});

test("the five minutes for one algorithm come first and are not what the day is about", () => {
  const five = block({ id: "f", skill: "drill:pll:Ga", title: "Ga perm, 10 slow and 10 fast", target: 10, need: 6, minutes: 5, spec: { type: "drill", kind: "pll", name: "Ga", maxMs: 2000, alternate: true } });
  const p = plan([warmUp(plan([])), five, drill, solves]);
  expect(drillOf(p)!.id).toBe("d");
  expect(roundsOf(p)!.map((b) => b.id)).toEqual(["d", "s"]);
  expect(nextBlock(plan([did(p.blocks[0], 3), five, drill, solves]), 0)!.id).toBe("f");
  expect(nextBlock(plan([did(p.blocks[0], 3), did(five, 6), drill, solves]), 0)!.id).toBe("d");
  // an older plan, all about it
  expect(drillOf(plan([five, solves]))!.id).toBe("f");
});

test("time practised leaves breaks out", () => {
  const p = plan([did(drill, 8), did(solves, 9)].map((b, k) => ({ ...b, startedAt: [0, 100][k] * MIN, lastAt: [10, 112][k] * MIN })));
  expect(spentMs(p, 0, 113 * MIN)).toBe(23 * MIN);
  expect(spentMs(p, 0, 200 * MIN)).toBe(22 * MIN);
});

/** Share of blocks of `n` tries in which the exercise is changed. */
function changes(rate: number, n: number, dir: "easier" | "harder", grows = false): number {
  let seed = 7;
  const random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
  let hits = 0;
  const RUNS = 4000;
  for (let r = 0; r < RUNS; r++)
    for (let done = 1, passed = 0; done <= n; done++) {
      if (random() < rate) passed++;
      const step = stepNow({ done, passed, left: n - done, grows });
      if (step === dir) hits++;
      if (step) break;
    }
  return hits / RUNS;
}
test("the exercise changes when the mark is clearly wrong, hardly when it fits, never on a few tries", () => {
  for (let done = 0; done < EASIER_FROM; done++) expect([stepNow({ done, passed: 0, left: 20 }), stepNow({ done, passed: done, left: 20 })]).toEqual([null, null]);
  expect(stepNow({ done: 10, passed: 0, left: 3 })).toBeNull();
  // the mark fits: 6 in 10 is asked, 7 in 10 is what a passed block looks like
  expect(changes(0.6, 20, "easier")).toBeLessThan(0.08);
  expect(changes(0.6, 20, "harder")).toBeLessThan(0.02);
  expect(changes(0.7, 20, "easier")).toBeLessThan(0.025);
  expect(changes(0.7, 20, "harder")).toBeLessThan(0.04);
  // still in reach: rarely
  expect(changes(0.5, 20, "easier")).toBeLessThan(0.25);
  // short crosses grow sooner: rarely when the mark just fits, nearly always when it is easy
  const grow = (p: number) => changes(p, 20, "harder", true);
  expect(grow(0.6)).toBeLessThan(0.3);
  expect(grow(0.9)).toBeGreaterThan(0.9);
  // clearly wrong
  expect(changes(0.2, 20, "easier")).toBeGreaterThan(0.85);
  expect(changes(0.97, 20, "harder")).toBeGreaterThan(0.7);
});

test("a step moves one thing, and what is asked is said the same way as in the plan", () => {
  const skills: SkillId[] = ["cross", "first-pair", "two-pairs", "slots:all", "slots:moves", "slots:BR+BL", "recog:pll", "drill:pll:T", "fix:pll:T"];
  for (const s of skills) {
    const b = draftBlock(s, { rows: [], level: 12, history: [] }, true);
    // (an algorithm finds its mark first)
    if (!(b.spec.type === "drill" && b.spec.first)) expect(b.goal).toBe(goalText(b.spec, b));
    expect(b.goal.length).toBeGreaterThan(10);
  }
  const cross = draftBlock("cross", { rows: [], level: 12, history: [] }).spec;
  expect(cross).toMatchObject({ level: 5, maxPauseMs: 600 });
  expect(stepSpec(cross, "easier", 12)).toMatchObject({ spec: { level: 4, maxPauseMs: 600 }, words: "the crosses are one turn shorter" });
  // length first, then time
  expect(stepSpec(cross, "harder", 12)).toMatchObject({ spec: { level: 6, maxPauseMs: 600 }, words: "the crosses are one turn longer" });
  expect(stepSpec({ ...cross, level: 6 } as BlockSpec, "harder", 12)).toMatchObject({ spec: { level: 6, maxPauseMs: 500 }, words: "a stop may last 0.5 s" });
  // timed solves are the test, the lookahead drill has its own beat, a slow drill has no mark
  expect([solves.spec, drill.spec, draftBlock("fix:pll:T", { rows: [], level: 12, history: [] }).spec].map((x) => stepSpec(x, "easier", 12))).toEqual([null, null, null]);
});

test("what was reached and the end, in at most three sentences", () => {
  expect(reachedText(did(second, 17))).toBe("17 of 25 PLLs started within 0.9 s.");
  // of a changed block the part since
  expect(reachedText({ ...did(second, 16), changed: { at: 1, done: 8, passed: 2, harder: false, said: "" } })).toBe("14 of 17 PLLs started within 0.9 s.");
  const p = plan([did(warmUp(plan([])), 3), did(drill, 8), did(solves, 5)], { session: { startedAt: 0 } });
  const end = endText(p, 28 * MIN, plan([drill, solves]));
  expect(end[0]).toBe("You did 12 F2Ls and 15 timed solves in 28 minutes.");
  expect(end[1]).toBe("In the drill it works, in a solve not yet: 5 of 15 solves without a wait over 1.0 s before a pair.");
  expect(end[2]).toBe("Next time: the same once more.");
  // what it takes to move on is said only where it stays the same
  expect(endText(p, 28 * MIN, plan([drill, solves]), "", "One more day like this.")[2]).toBe("Next time: the same once more. One more day like this.");
  expect(endText(p, 28 * MIN, plan([second, solves]), "", "One more day like this.")[2]).not.toContain("One more day");
  expect(endText(p, 28 * MIN, plan([second, solves]))[2]).toBe("Next time: Seeing the last layer, then solves with one task.");
  const pair: StoredBlock = { ...drill, skill: "first-pair", title: "15 crosses with the first pair", spec: { type: "cross-pair", level: 4, bottom: "U", maxPauseMs: 500, maxWaitMs: 1500 } };
  const edge: StoredBlock = { ...pair, title: "15 crosses with one corner and its edge", goal: "You know where it is after the cross, in 9 of 15", spec: { type: "cross-edge", level: 3, bottom: "U" } };
  expect(endText(plan([did(pair, 1)]), MIN, plan([edge]))[2]).toBe("Next time, one step easier: 15 crosses with one corner and its edge.");
  expect(endText(plan([did(warmUp(plan([])), 2, 2), drill]), MIN, null)).toEqual(["That was only the warm-up."]);
  // stopped after four tries: nothing learned from four
  expect(endText(plan([did(drill, 1, 4), solves]), 4 * MIN, null)).toEqual(["You did 4 of 12 F2Ls."]);
  // what a title asks for is not what was done
  const said = (title: string) => endText(plan([did({ ...drill, title }, 1, 4)]), 4 * MIN, null)[0];
  expect(["12 solves without a mistake, slower is fine", "12 F2Ls in fewer turns", "12 fast F2Ls", "12 F2Ls without a stop inside a pair"].map(said)).toEqual(["You did 4 of 12 solves.", "You did 4 of 12 F2Ls.", "You did 4 of 12 F2Ls.", "You did 4 of 12 F2Ls."]);
});

test("one side all the way round: four the same way, not too slowly, not at once", () => {
  const play = (moves: string[], step = 200, from = 1000) => {
    const r = roundTurn(0);
    return moves.map((m, i) => isRound(r.push(m, from + i * step)));
  };
  expect(play(["R", "R", "R", "R"])).toEqual([false, false, false, true]);
  expect(play(["R", "R'", "R", "R", "R", "R"]).at(-1)).toBe(true);
  expect(play(["R", "R", "R", "R'"]).some(Boolean)).toBe(false);
  expect(play(["U", "R", "U", "R", "U", "R"]).some(Boolean)).toBe(false);
  expect(play(["R", "R", "R", "R"], 1600).some(Boolean)).toBe(false);
  // turned on from the last solve
  expect(play(["U", "U", "U", "U"], 150, 100).some(Boolean)).toBe(false);
});

test("a side turned further than round is not the first turn of what opens", async () => {
  const holds: { fn: (m: string) => void; given: boolean }[] = [];
  const take = (fn: (m: string) => void) => {
    const h = { fn, given: false };
    holds.push(h);
    return () => (h.given = true);
  };
  keepRest("R", take);
  keepRest("R", take);
  await new Promise((r) => setTimeout(r, MORE_MS * 0.6));
  holds[0].fn("R");
  // another side: that is meant
  holds[1].fn("U");
  expect(holds.map((h) => h.given)).toEqual([false, true]);
  await new Promise((r) => setTimeout(r, MORE_MS * 0.6));
  expect(holds[0].given).toBe(false);
  await new Promise((r) => setTimeout(r, MORE_MS));
  expect(holds[0].given).toBe(true);
});

test("the subject is shown before its first try, once, and again after a week", () => {
  const at = (day: string, skill: SkillId) => plan([did(drill, 8)], { day, session: { startedAt: 1, lesson: skill } });
  const today = plan([warmUp(plan([])), drill, solves]);
  expect(lessonDue(drill, today, [])).toBe(true);
  expect(lessonDue(solves, today, [])).toBe(false);
  expect(lessonDue({ ...drill, done: 1 }, today, [])).toBe(false);
  expect(lessonDue(drill, { ...today, session: { startedAt: 1, lesson: "lookahead" } }, [])).toBe(false);
  expect(lessonDue(drill, today, [at("2026-12-21", "lookahead")])).toBe(false);
  expect(lessonDue(drill, today, [at("2026-12-20", "lookahead")])).toBe(true);
  // another subject in between does not matter
  expect(lessonDue(drill, today, [at("2026-12-26", "cross")])).toBe(true);
});

test("the end says only what happened, whichever of drill and solves passed", () => {
  const say = (d: number, s: number, x: Partial<StoredBlock> = {}) => endText(plan([did(drill, d), { ...did(solves, s), ...x }]), 28 * MIN, null)[1];
  expect(say(8, 12)).toStartWith("In the drill it works, and in your solves too: 12 of 15 solves");
  expect(say(8, 5)).toStartWith("In the drill it works, in a solve not yet: 5 of 15");
  expect(say(2, 12)).toStartWith("The drill is still hard, your solves were fine: 12 of 15");
  expect(say(2, 5)).toStartWith("Neither the drill nor the solves are there yet: 5 of 15");
  // stopped early: by the share of what was done, not as failed
  expect(say(8, 8, { done: 8 })).toStartWith("In the drill it works, and in your solves too: 8 of 8");
  // made easier in the middle
  expect(endText(plan([{ ...did(drill, 8), changed: { at: 1, done: 4, passed: 0, harder: false, said: "" } }, did(solves, 5)]), 28 * MIN, null)[1]).toStartWith("One step easier the drill works, in a solve not yet");
  // slow ones first: those at full speed are what counts
  const inside = { type: "solves", mark: "f2l_inside", maxMs: 0 } as const;
  const slow = { ...solves, title: "4 slow solves", target: 4, need: 3, spec: inside };
  const full = { ...slow, id: "full", title: "4 timed solves", need: 2 };
  const end = (d: number, a: StoredBlock, b: StoredBlock) => endText(plan([did(drill, d), a, b]), 28 * MIN, null)[1];
  // the lookahead drill in the words of its goal
  for (const [goal, words] of [["The next pair found, and no stop inside this one, in 6 of 8", "the next pair found, and no stop inside this one"], ["No stop inside a pair and no turns for nothing, in 6 of 8", "no stop inside a pair and no turns for nothing"]])
    expect(reachedText(did({ ...drill, goal, target: 8, need: 6, spec: { type: "lookahead", step: "find" } }, 6))).toBe(`6 of 8 F2Ls with ${words}.`);
  expect(end(8, did(slow, 4), did(full, 1))).toBe("In the drill it works, in a solve not yet: 1 of 4 solves without a stop inside a pair.");
  expect(end(2, did(slow, 4), did(full, 2))).toBe("The drill is still hard, your solves were fine: 2 of 4 solves without a stop inside a pair.");
  expect(end(8, did(slow, 4), full)).toBe("In the drill it works, and in your solves too: 4 of 4 slow solves without a stop inside a pair.");
});
