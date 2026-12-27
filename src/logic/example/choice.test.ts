/** Found in 8 histories each at 60 / 120 / 250 F2Ls: any pair at random 3 / 3 / 7, front slots first 1 / 5 / 8, never the joined one 3 / 7 / 8. No habit planted, 20 histories each, twice: none in 120. */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { applyMoves, checks, view } from "@wodzik/cubecore/core";
import { type F2lOptions, syntheticF2ls } from "../../testing/syntheticF2l";
import { goodSolution } from "../f2lPatterns/good";
import { type F2lRow, rawOfAttempt, rowOf } from "../f2lPatterns/rows";
import { patterns } from "../f2lPatterns/patterns";
import { statementText } from "../f2lPatterns/words";
import { howTo } from "../practice/howTo";
import { type Option, clearlyEasier, choiceOf, optionsAt } from "./choice";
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
        expect(s.title).toMatch(/^Here you took .* was ready\.$/);
        expect(s.show.tokens.length).toBeLessThan(s.own!.tokens.length);
        expect(s.show.watch).not.toBe(s.own!.watch);
      }
    expect(seen).toBeGreaterThan(1);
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
