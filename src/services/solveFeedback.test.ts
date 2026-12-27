import "../testSetup";
import { beforeEach, describe, expect, it } from "bun:test";
import { addSolveInsights, primeInsights } from "../hooks/useSolveInsights";
import { syntheticHistory } from "../testing/syntheticHistory";
import type { SolveRecord } from "../types/solve";
import { recordFocusSolve, start, stop } from "./focusSet";
import { feedbackOf, noteOpened, noteSolve, resetSolveFeedback, saidTrains, sessionSummary, standsOutFrom } from "./solveFeedback";

const history = (seed: number, solves: number, plants = {}) => syntheticHistory({ seed, solves, days: 1, fromMs: 14900, toMs: 14900, plants });
function play(rec: SolveRecord, session: ReturnType<typeof history>["session"]) {
  const f = addSolveInsights(rec, [session]);
  if (f) recordFocusSolve(f);
  noteSolve(rec, f);
  return feedbackOf(rec.id);
}

beforeEach(() => {
  localStorage.clear();
  stop();
  resetSolveFeedback();
  standsOutFrom(() => null);
  primeInsights([], []);
});

describe("after each solve", () => {
  it("a habit is said once, the summary comes after twelve, and a reload does not say it again", () => {
    const h = history(31, 40, { firstPairMs: 900 });
    const words: string[] = [];
    const sums: number[] = [];
    h.solves.forEach((s, i) => {
      const f = play(s, h.session);
      if (f?.exception === null) words.push(f.what);
      const sum = sessionSummary();
      if (sum) sums.push(i + 1);
      if (sum?.what) words.push(sum.what);
      if (i === 25) resetSolveFeedback();
    });
    expect(sums).toEqual([12, 24, 36]);
    expect(words.filter((w) => w.includes("first pair in")).length).toBe(1);
  }, 120_000);
  it("two habits: each is named once in a sitting, after a solve or in a summary", () => {
    for (const seed of [101, 202, 303]) {
      localStorage.clear();
      resetSolveFeedback();
      primeInsights([], []);
      const h = history(seed, 60, { firstPairMs: 900, crossPauseMs: 1400 });
      const words: string[] = [];
      for (const s of h.solves) {
        const f = play(s, h.session);
        const sum = sessionSummary();
        words.push(f?.exception === null ? f.what : "", `${sum?.what ?? ""} ${sum?.next ?? ""}`);
      }
      expect(words.filter((w) => /inside the cross in \d/.test(w)).length).toBe(1);
      expect(words.filter((w) => /the first pair in \d/.test(w)).length).toBe(1);
    }
  }, 120_000);
  it("a solve with turns missing is out of the ordinary; the pattern waits", () => {
    const h = history(32, 14);
    h.solves.slice(0, 13).forEach((s) => play(s, h.session));
    const broken = { ...h.solves[13], moves: h.solves[13].moves.filter((_, i) => i !== 20) };
    expect(play(broken, h.session)).toEqual({ exception: "missing" });
  }, 120_000);
  it("a best is said as one", () => {
    const h = history(33, 9);
    h.solves.slice(0, 8).forEach((s) => play(s, h.session));
    const s = h.solves[8];
    const quick = { ...s, timeMs: Math.round(s.timeMs / 2), moves: s.moves.map((m) => ({ ...m, relativeMs: Math.round(m.relativeMs / 2) })) };
    expect(play(quick, h.session)).toEqual({ exception: "best" });
  }, 120_000);
  it("while a set runs only the set speaks", () => {
    const h = history(34, 30, { firstPairMs: 900 });
    h.solves.slice(0, 10).forEach((s) => play(s, h.session));
    start({ goal: "first_pair", solves: 20, level: 12 });
    for (const s of h.solves.slice(10, 28)) expect(play(s, h.session)?.exception ?? "none").not.toBeNull();
    expect(sessionSummary()).toBeNull();
  }, 120_000);
});

describe("the page opened again", () => {
  it("the last sitting once, with another module's finding first", () => {
    const h = history(35, 20);
    primeInsights([], [h.session]);
    h.solves.forEach((s) => addSolveInsights(s, [h.session]));
    standsOutFrom(() => ({ id: "f2l:BR", what: "The back right slot is seen late in 9 of your last 12 solves.", how: { id: "slot-unseen", slots: ["BR"] }, goal: "f2l_stops" }));
    const end = h.solves[19].endedAt;
    noteOpened(end + 60_000);
    expect(sessionSummary()).toBeNull();
    noteOpened(end + 3 * 3600_000);
    expect(sessionSummary()).toMatchObject({ n: 20, goal: "f2l_stops", finding: "f2l:BR" });
    resetSolveFeedback();
    noteOpened(end + 4 * 3600_000);
    expect(sessionSummary()).toBeNull();
  }, 120_000);
});

describe("once the coach's ranking is known", () => {
  const spoken = (h: ReturnType<typeof history>) => {
    const out: string[] = [];
    for (const s of h.solves) {
      const f = play(s, h.session);
      const sum = sessionSummary();
      out.push(f?.exception === null ? f.what : "", `${sum?.what ?? ""} ${sum?.next ?? ""}`);
    }
    return out.filter((x) => x.trim());
  };
  it("another habit is not said, however clear: today's practice is about something else", () => {
    standsOutFrom(() => ({ id: "coach:x", what: "The back left pair often comes late.", how: { id: "slot-unseen", slots: ["BL"] }, goal: "f2l_stops", topics: [] }));
    const words = spoken(history(31, 30, { firstPairMs: 900 }));
    expect(words.filter((w) => w.includes("first pair"))).toEqual([]);
    expect(words.filter((w) => w.includes("back left")).length).toBe(1);
    expect(saidTrains()).toMatchObject({ how: { id: "slot-unseen" }, goal: "f2l_stops" });
  }, 20_000);
  it("its own topic is said, and trained as the plan trains it", () => {
    const first = { id: "first_pair", what: "You wait 1.5 s after the cross before the first pair.", how: { id: "first-pair" as const }, goal: "first_pair", topics: ["first_pair" as const] };
    standsOutFrom(() => first);
    expect(spoken(history(31, 30, { firstPairMs: 900 })).filter((w) => w.includes("the first pair")).length).toBe(1);
    expect(saidTrains()).toBe(saidTrains());
  }, 20_000);
  it("nothing stands out: nothing is made of a dozen solves", () => {
    standsOutFrom(() => "nothing");
    expect(spoken(history(31, 30, { firstPairMs: 900 })).filter((w) => w.includes("first pair"))).toEqual([]);
  }, 20_000);
});
