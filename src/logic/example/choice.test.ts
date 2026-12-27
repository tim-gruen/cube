/** Found in 8 histories each at 60 / 120 / 250 F2Ls: any pair at random 0 / 0 / 5, front slots first 0 / 1 / 8, never the joined one 1 / 7 / 7. No habit planted, 12 histories each, two kinds of solver: none. */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { FRAMES, type State, applyMoves, checks, view } from "@wodzik/cubecore/core";
import { type F2lOptions, syntheticF2ls } from "../../testing/syntheticF2l";
import { goodSolution } from "../f2lPatterns/good";
import { type F2lRow, rawOfAttempt, read, rowOf } from "../f2lPatterns/rows";
import { patterns } from "../f2lPatterns/patterns";
import { statementText } from "../f2lPatterns/words";
import { howTo } from "../practice/howTo";
import { CLEAR, EASY, type Option, SAVES, clearlyEasier, choiceOf, optionsAt } from "./choice";
import { choiceHabit, choiceText } from "./choiceHabit";
import { stopsOf } from "./stops";

setDefaultTimeout(180_000);
type Choose = NonNullable<F2lOptions["choose"]>;
const made = (choose: Choose | undefined, tries: number, seed: number) => syntheticF2ls({ tries, seed, ...(choose && { choose }) }).map((m) => rawOfAttempt(m.attempt)!);
const rows = (choose: Choose | undefined, tries: number, seed: number): F2lRow[] => made(choose, tries, seed).flatMap((r) => rowOf(r) ?? []).reverse();
const by = (key: (o: Option) => number): Choose => (v) => optionsAt(v).sort((a, b) => key(a) - key(b) || a.turns - b.turns)[0].slot;
const frontFirst = by((o) => (o.slot[0] === "F" ? 0 : 1));
const taste: Choose = (v, _o, next) => optionsAt(v).map((o) => ({ o, x: o.turns + (next() - 0.5) * 4 })).sort((a, b) => a.x - b.x)[0].o.slot;

describe("which pair was taken", () => {
  test("a habit is found, and which one", () => {
    expect(choiceHabit(rows(frontFirst, 250, 1))?.kind).toBe("back");
    expect(choiceHabit(rows(by((o) => (o.joined ? 1 : 0)), 250, 1))?.kind).toBe("joined");
  });
  test("a solver with a taste of their own hears nothing", () => {
    for (const seed of [1, 2, 3]) expect(choiceHabit(rows(taste, 120, seed))).toBeNull();
    expect(choiceHabit(rows(undefined, 250, 4))).toBeNull();
  });
  test("it is one of the F2L patterns, with a practice of its own", () => {
    const list = rows(frontFirst, 120, 3);
    const s = patterns(list).statements;
    const t = statementText({ type: "choice", choice: choiceHabit(list)! });
    expect(s.some((x) => x.type === "choice")).toBe(true);
    expect(t.how).toEqual({ id: "pair-choice" });
    expect(howTo(t.how).exercise).toEqual({ skill: "lookahead" });
    const h = choiceHabit(list)!;
    expect(choiceText(h).line).toContain(`${h.passed} times in ${h.n}`);
    expect(h.examples.length).toBeGreaterThan(1);
  });
  test("passed over: on top, short, and the F2L longer for it", () => {
    let seen = 0;
    for (const raw of made(frontFirst, 40, 2))
      for (const s of stopsOf({ f2l: raw, scrambled: raw.start, cross: [] }).filter((x) => x.kind === "choice")) {
        seen++;
        expect(s.title).toMatch(/^Here you took .* was (ready|easier)\.$/);
        expect(s.show.tokens.length).toBeLessThan(s.own!.tokens.length);
        expect(s.show.watch).not.toBe(s.own!.watch);
      }
    expect(seen).toBeGreaterThan(1);
  });
  test("true as the cube was held, in words that agree with each other", () => {
    let seen = 0;
    for (const { attempt } of syntheticF2ls({ tries: 250, seed: 1, rotate: 0.4, choose: (_v, open, next) => open[Math.floor(next() * open.length)] })) {
      const raw = { ...rawOfAttempt(attempt)!, pace: null };
      for (const s of stopsOf({ f2l: raw, scrambled: raw.start, cross: [] }).filter((x) => x.kind === "choice")) {
        seen++;
        const v = view(s.state, FRAMES[s.frameId]);
        const o = optionsAt(v).find((x) => x.slot === s.show.watch)!;
        expect(o.onTop && o.turns <= EASY).toBe(true);
        expect(s.own!.tokens.length - o.turns).toBeGreaterThanOrEqual(CLEAR);
        expect(s.title.includes("ready")).toBe(o.joined || o.turns <= 4);
        // the turns stand beside the two ways, no other count next to them
        expect(s.text).not.toMatch(/\d/);
        // what is in view after it is not known once the cube was turned
        if (s.show.tokens.some((t) => /[xyz]/.test(t))) expect(s.text).not.toContain("in view");
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
  test("a choice that was as good in the end is not blamed", () => {
    const best = (v: State): number => {
      const ways = checks.SLOTS.flatMap((s) => goodSolution(v, s) ?? []);
      return ways.length ? Math.min(...ways.map((g) => g.turns + best(applyMoves(v, g.tokens.join(" "))))) : 0;
    };
    let blamed = 0;
    for (const { attempt } of syntheticF2ls({ tries: 120, seed: 2, choose: (_v, open, next) => open[Math.floor(next() * open.length)] })) {
      const raw = rawOfAttempt(attempt)!;
      const { turns, views, pairs } = read(raw);
      for (const p of pairs.filter((x) => x.slots.length === 1)) {
        const v = views[p.first ? turns[p.first - 1].last + 1 : 0];
        const after = views[turns[p.last].last + 1];
        const c = choiceOf(v, p.slots[0], p.used, after, raw.frame, null);
        if (!c?.passed) continue;
        blamed++;
        const easy = goodSolution(v, c.easy)!;
        expect(p.used + best(after) - (easy.turns + best(applyMoves(v, easy.tokens.join(" "))))).toBeGreaterThanOrEqual(SAVES);
      }
    }
    expect(blamed).toBeGreaterThan(10);
  });
  test("the pair taken gets the credit for what it set up", () => {
    const o = (turns: number, whole: number): Option => ({ slot: "FR", turns, whole, onTop: true, joined: false, stuck: false });
    expect(clearlyEasier(o(4, 25), o(9, 30))).toBe(true);
    expect(clearlyEasier(o(4, 29), o(9, 30))).toBe(false);
    expect(clearlyEasier({ ...o(4, 25), onTop: false }, o(9, 30))).toBe(false);
    // taking the easy one is never passing it over
    for (const raw of made(frontFirst, 20, 3)) {
      const v = view(raw.start, raw.frame);
      const easy = optionsAt(v).sort((a, b) => a.whole - b.whole)[0];
      const good = goodSolution(v, easy.slot);
      if (good && checks.crossSolved(v)) expect(choiceOf(v, easy.slot, good.turns, applyMoves(v, good.tokens.join(" ")), raw.frame, null)?.passed ?? false).toBe(false);
    }
  });
});
