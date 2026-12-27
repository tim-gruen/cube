/** Many seeds were measured by hand (20 each, see the numbers below); here a few, so that the suite stays quick. */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { type State, applyMoves, checks, formatAlg, solvedState, toFaceTurns, unreframe, view } from "@wodzik/cubecore/core";
import { type F2lOptions, syntheticF2ls } from "../../testing/syntheticF2l";
import { frameForBottom } from "../trainerCatalog";
import { rng } from "../../testing/syntheticHistory";
import { type Focus, f2lFor, fits } from "./focus";
import { type Report, type Statement, type WeakCase, patterns, setResult } from "./patterns";
import { type F2lRow, exampleOf, rawOfAttempt, rowOf } from "./rows";
import { type PracticeId, howTo, skillOf } from "../practice/howTo";
import { drillSetup, setText, silence, statementText, weakCounts, weakHow, weakText } from "./words";
import { pairText } from "../insights/f2lAlgs";
import { F2L_WAYS } from "./cases";
import { clearlyBetter, goodSolution, solves } from "./good";

// hundreds of F2Ls are made up and read
setDefaultTimeout(180_000);

const rows = (o: F2lOptions): F2lRow[] => syntheticF2ls(o).flatMap((m) => rowOf(rawOfAttempt(m.attempt)!) ?? []);
const names = (r: Report) => r.statements.map((s) => statementText(s).how.id as string);

// Found in 20 histories each at 30 / 60 / 120 tries: slot 13 / 20 / 20, last pair 15 / 19 / 20, hidden pieces 9 / 17 / 19,
// after a long pair 8 / 12 / 20, beat 18 / 20 / 20, cases 8 / 18 / 20, filler 20 / 20 / 20. Nothing planted: 6 false in 480 looks.
describe("planted weaknesses", () => {
  test.each([
    ["a slot", { plants: { slots: { BL: 0.4 } } }, "slot-unseen"],
    ["the back", { plants: { slots: { BL: 0.5, BR: 0.5 } } }, "slot-unseen"],
    ["the last pair", { plants: { order: { 4: 0.4 } } }, "late-pair"],
    ["a beat", { pace: (n: number) => 100 + 10 * (n % 5), plants: { abovePace: { pace: 120, more: 0.4 } } }, "pace-limit"],
    ["turns for nothing", { miss: 0.5, lostWay: { "to-and-fro": 1, undone: 1 } }, "undo-start"],
  ] as [string, F2lOptions, PracticeId][])("%s", (_n, o, key) => {
    expect(names(patterns(rows({ tries: 80, seed: 15, ...o })))).toContain(key);
  });
  test("a case done the long way is listed, with an own try that a shorter way solves as well", () => {
    const made = syntheticF2ls({ tries: 120, seed: 8, plants: { longCases: ["F2L 1", "F2L 4"] } });
    const r = patterns(made.flatMap((m) => rowOf(rawOfAttempt(m.attempt)!) ?? []));
    const w = r.weak.find((x) => ["F2L 1", "F2L 4"].includes(x.caseId))!;
    const ex = exampleOf(rawOfAttempt(made.find((m) => m.attempt.id === w.example.id)!.attempt)!, w.example.slot)!;
    expect(ex.own.length).toBeGreaterThan(ex.better.length);
    expect(solves(ex.setup, ex.slot!, ex.better)).toBe(true);
    expect(solves(ex.setup, ex.slot!, ex.own)).toBe(true);
  });
  test("after a long pair, in timed solves: their first pair has a wait and no pair before it", () => {
    // found by the simulated learners: the second round of questions asked "after a long pair?" of a first pair, and threw
    const solves = rows({ tries: 120, seed: 5, miss: 0.1, plants: { afterLong: { turns: 9, more: 0.6 } } }).map((r): F2lRow => ({ ...r, src: "solve", pace: null, pairs: r.pairs.map((p, k) => (k ? p : { ...p, wait: 0 })) }));
    expect(names(patterns(solves))).toContain("after-long");
  });
  test("trained away: no longer said", () => {
    const old = rows({ tries: 60, seed: 3, endAt: Date.UTC(2026, 10, 1), plants: { slots: { BL: 0.4 } } });
    const now = rows({ tries: 60, seed: 6, miss: 0.2 }).map((r) => ({ ...r, id: `n${r.id}` }));
    expect(names(patterns(old))).toContain("slot-unseen");
    expect(names(patterns([...old, ...now]))).not.toContain("slot-unseen");
  });
});

describe("slots as held, and slots as at the start of an F2L", () => {
  // the drill knows the grip, timed solves (the same F2Ls, as they are read there) do not
  const asSolves = (rs: F2lRow[]) => rs.map((r): F2lRow => ({ ...r, id: `s${r.id}`, src: "solve", pace: null, pairs: r.pairs.map((p) => ({ ...p, held: null, into: null, hidden: null })) }));
  const slotsOf = (r: Report) => r.statements.flatMap((s) => (s.type === "habit" && s.habit.slot ? [s.habit] : []));
  const weak = rows({ tries: 80, seed: 15, plants: { slots: { BL: 0.4 } } });
  test("one source without a gyroscope: its slots are not counted with the other's", () => {
    const r = patterns([...weak, ...asSolves(rows({ tries: 80, seed: 5, plants: { slots: { FR: 0.5 } } }))]);
    expect(slotsOf(r).map((h) => h.slot)).toEqual(["BL"]);
    expect(slotsOf(r)[0].n).toBe(r.slots.drill.find((s) => s.slot === "BL")!.n);
    expect(slotsOf(r)[0].atStart).toBeUndefined();
    // its own picture has them, with the note
    expect(r.held).toEqual({ drill: true, solve: false });
    expect(r.slots.solve.reduce((a, s) => a + s.n, 0)).toBeGreaterThan(200);
  });
  test("no gyroscope at all: named as at the start, and said so", () => {
    const [h] = slotsOf(patterns(asSolves(weak)));
    expect([h.slot, h.atStart]).toEqual(["BL", true]);
    expect(statementText({ type: "habit", habit: h }).counts).toContain("as at the start");
  });
  test("a case is named after a slot as held, from those tries alone", () => {
    const long = { tries: 120, plants: { longCases: ["F2L 1", "F2L 4"] } };
    const [known, not] = [rows({ ...long, seed: 8 }), asSolves(rows({ ...long, seed: 9 }))];
    expect(patterns([...known, ...not]).weak.find((w) => w.caseId === "F2L 4")!.held).toBe(true);
    expect(patterns(not).weak.every((w) => !w.held)).toBe(true);
  });
});

describe("one weak case: what is said and trained is what the turns show", () => {
  /** In and out once, then the good way: always too long, and hardly twice the same. */
  const several: F2lOptions["way"] = (v, slot, next) => {
    if (goodSolution(v, slot)?.caseId !== "F2L 4") return null;
    const side = { FR: "R", FL: "L'", BR: "R'", BL: "L" }[slot];
    const back = side.endsWith("'") ? side[0] : `${side}'`;
    const head = [side, ["U", "U'", "U2"][Math.floor(next() * 3)], back];
    const rest = goodSolution(applyMoves(v, head.join(" ")), slot);
    return rest && [...head, ...rest.tokens];
  };
  const weakOf = (o: F2lOptions) => patterns(rows({ tries: 120, ...o })).weak.find((w) => w.caseId === "F2L 4")!;
  test.each([
    ["too long", { seed: 9, plants: { longCases: ["F2L 4"] } }, "long", "case-long", /^F2L 4 takes you \d+ turns, \d are enough\.$/],
    ["several ways", { seed: 9, way: several }, "long", "case-long", /different ways|takes you/],
    ["turns taken back in a good way", { seed: 9, plants: { cases: { "F2L 4": { more: 0.6, way: "undone" } } } }, "wasted", "alg-wrong", /^You often make turns for nothing in F2L 4\.$/],
    ["only the stop before it", { seed: 9, plants: { cases: { "F2L 4": { more: 0.6, way: "stop" } } } }, "late", "case-late", /^F2L 4 often comes late\.$/],
  ] as [string, F2lOptions, WeakCase["why"], PracticeId, RegExp][])("%s", (_n, o, why, how, text) => {
    const w = weakOf(o);
    expect({ why: w.why, how: weakHow(w).id }).toEqual({ why, how });
    expect(weakText(w)).toMatch(text);
    expect(`${weakText(w)} ${weakCounts(w)}`).not.toContain("goes wrong");
    if (why === "long") expect(w.used - w.good).toBeGreaterThan(1.5);
    // a good way: nothing of too many turns
    else expect([w.usual, w.over <= 0.5, weakCounts(w).includes("are enough")]).toEqual([true, true, false]);
  });
  test("the same with the app's algorithms known: a turn taken back is not the start of the next algorithm", () => {
    const known = new Set(Object.values(F2L_WAYS).flatMap((ways) => Object.values(ways).flat().map((alg) => pairText(formatAlg(toFaceTurns(alg).moves).split(" ")))));
    const made = syntheticF2ls({ tries: 120, seed: 9, plants: { cases: { "F2L 4": { more: 0.6, way: "undone" } } } });
    const w = patterns(made.flatMap((m) => rowOf(rawOfAttempt(m.attempt)!, known) ?? [])).weak.find((x) => x.caseId === "F2L 4")!;
    expect([w.why, w.usual, w.wasted > w.n / 2]).toEqual(["wasted", true, true]);
    // … and turns that cancel do not make a long way a listed one
    const v = applyMoves(solvedState(), "R U' R'");
    expect(clearlyBetter(goodSolution(v, "FR")!, "R U R' R U' R' R U R'".split(" "))).toBe(true);
  });
  test("already good: not named", () => expect(weakOf({ seed: 9 })).toBeUndefined());
  test("several ways that all cost turns, none of them usual", () => {
    const base = rows({ tries: 40, seed: 3 });
    const ways = ["a", "b", "c", "d", "e", "f"].map((way, i): F2lRow => ({ ...base[i], id: way, pairs: [{ ...base[i].pairs[1], caseId: "F2L 41", way, used: 10, lost: 0, kinds: [], good: 7, ideal: 7, stop: false, into: "FR" }] }));
    const w = patterns([...base, ...ways]).weak.find((x) => x.caseId === "F2L 41")!;
    expect(weakHow(w).id).toBe("case-long");
    expect(`${weakText(w)} ${weakCounts(w)}`).toContain("6 different ways");
  });
  test("a case that comes late: F2Ls in which it is next after an easy pair, counted by itself", () => {
    const focus: Focus = { kind: "case", caseId: "F2L 37", slot: "BL" };
    expect(drillSetup({ id: "case-late", kind: "f2l", name: "F2L 37", slots: ["BL"] })).toMatchObject({ focus, goal: { caseId: "F2L 37" } });
    for (const seed of [1, 2, 3]) {
      const search = f2lFor(focus, rng(seed).next);
      let r = search.next();
      while (!r.done) r = search.next();
      expect(checks.crossSolved(r.value) && checks.solvedPairs(r.value).length === 0).toBe(true);
      const after = checks.SLOTS.filter((s) => s !== "BL").map((s) => applyMoves(r.value as State, goodSolution(r.value as State, s)!.tokens.join(" ")));
      expect(after.some((v) => goodSolution(v, "BL")?.caseId === "F2L 37")).toBe(true);
    }
  });
});

describe("nothing planted", () => {
  test("silent, and says so", () => {
    for (const o of [{ seed: 8 }, { seed: 15, rotate: 0.3 }, { seed: 22, pace: (n: number) => 100 + 10 * (n % 5) }]) {
      const r = patterns(rows({ tries: 60, ...o }));
      expect(r.statements.map((s) => statementText(s).title)).toEqual([]);
      expect(silence(r)).toContain("No pattern");
    }
  });
  test("few tries: counts and how many are missing, no claim", () => {
    const r = patterns(rows({ tries: 6, miss: 0.9 }));
    expect([r.enough, r.more, r.statements.length, r.weak.length]).toEqual([false, 4, 0, 0]);
    expect(r.slots.drill.reduce((a, s) => a + s.n, 0)).toBe(18);
    expect(patterns([]).more).toBe(10);
  });
});

describe("a set against what it was for", () => {
  const set = rows({ tries: 10, seed: 2, miss: 0 });
  test("counts the pairs it was for", () => {
    const goal = { habit: { kind: "slot", slot: "BL" } } as const;
    const r = setResult(goal, set);
    expect(r.n).toBeGreaterThan(3);
    expect(setText(goal, r)).toBe(`Back left pair: ${r.n} of ${r.n} in time.`);
    expect(setResult({ waste: "filler" }, set)).toEqual({ good: 10, n: 10 });
    expect(setText({ waste: "filler" }, { good: 7, n: 10 })).toBe("3 of 10 had turns for nothing.");
  });
});

describe("F2Ls for a pattern", () => {
  test.each([[{ kind: "slot", slot: "BL" }], [{ kind: "back" }], [{ kind: "hidden" }], [{ kind: "stuck" }]] as [Focus][])("%o", (focus) => {
    const r = rng(7);
    const run = f2lFor(focus, r.next);
    let x = run.next();
    while (!x.done) x = run.next();
    expect(fits(x.value, focus)).toBeGreaterThanOrEqual(0.5);
    const frame = frameForBottom("U");
    // and still does on the cube, white down
    expect(fits(view(unreframe(x.value, frame), frame), focus)).toBe(fits(x.value, focus));
  });
});

describe("how to train it", () => {
  const habit = (kind: string, x = {}): Statement => ({ type: "habit", habit: { kind, n: 20, broke: 10, restN: 60, restBroke: 9, p: 0, cost: 1, ...x } }) as Statement;
  const ALL: Statement[] = [
    habit("slot", { slot: "BL" }),
    ...["back", "hidden", "stuck", "long", "after-back", "turned"].map((k) => habit(k)),
    ...[1, 2, 3, 4].map((order) => habit("order", { order })),
    { type: "pace", pace: { holds: 110, breaks: 120, below: { n: 30, broke: 3 }, above: { n: 30, broke: 20 }, p: 0, cost: 1 } },
    { type: "waste", waste: { key: "filler", inside: false, n: 9, f2ls: 12, turns: 3, p: 0, cost: 1 } },
    { type: "waste", waste: { key: "wrong", inside: false, n: 9, f2ls: 12, turns: 3, p: 0, cost: 1 } },
  ];
  test("every statement has an entry of the catalogue with an exercise in the app, and none says it twice", () => {
    const said = ALL.map(statementText);
    for (const s of said) {
      expect(howTo(s.how).how.length).toBeGreaterThan(0);
      expect(skillOf(s.how)).toBeTruthy();
      expect(JSON.stringify([s, howTo(s.how)])).not.toContain("undefined");
    }
    expect(new Set(said.map((s) => s.title)).size).toBe(ALL.length);
    expect(new Set(said.map((s) => JSON.stringify(s.how))).size).toBe(ALL.length);
  });
  test("the drill is set up for exactly that", () => {
    const of = (s: Statement) => drillSetup(statementText(s).how);
    expect(of(ALL[0])).toEqual({ step: null, focus: { kind: "slot", slot: "BL" }, pace: null, slower: false, goal: { habit: { kind: "slot", slot: "BL" } } });
    expect(of(ALL[1]).focus).toEqual({ kind: "back" });
    expect(of(ALL[11])).toEqual({ step: "beat", focus: null, pace: 110, slower: false, goal: null });
    expect(of(ALL[12])).toMatchObject({ step: "find", focus: null });
  });
});
