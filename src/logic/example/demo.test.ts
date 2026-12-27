import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { FRAMES, MASK_STATES, type State, applyMove, applyMoves, checks, invert, parseAlg, solvedState, view } from "@wodzik/cubecore/core";
import { seededRandom } from "@wodzik/cubecore/solve";
import { physicalLetter } from "../insights/held";
import { piecesOf } from "../f2lPatterns/read";
import type { RawF2l } from "../f2lPatterns/rows";
import { frameForBottom } from "../trainerCatalog";
import { type Waits, aheadMs, changed, demoMask, demoOf, followable, freeAfter, lineOf, together, waitsOf, waitsOfDemo, watchedAt } from "./demo";
import { pairsInOrder } from "./solve";

const frame = frameForBottom("U");
/** Random F2Ls with the cross done: a cross-solved cube, scrambled by pairs taken out. */
const random = seededRandom(7);
const starts: State[] = Array.from({ length: 14 }, () => {
  let s = solvedState();
  for (let i = 0; i < 12; i++) {
    const [out, back] = [["R", "R'"], ["L'", "L"], ["R'", "R"], ["L", "L'"], ["F'", "F"], ["B", "B'"]][Math.floor(random() * 6)];
    const u = ["U", "U2", "U'"][Math.floor(random() * 3)];
    s = applyMoves(s, [out, u, back, ["U", "U2", "U'"][Math.floor(random() * 3)]].map((t) => physicalLetter(frame, t)).join(" "));
  }
  return s;
});
const orders = new Map(starts.map((s) => [s, pairsInOrder(s, frame.id)!]));
const BEAT = 250;
/** Turned by a solver who stops `wait` before each pair. */
function raw(start: State, pairs: { tokens: readonly string[] }[], wait = 1000): RawF2l {
  let t = 0;
  const moves = pairs.flatMap((p, k) =>
    p.tokens.flatMap((x, i) => {
      t += BEAT + (i === 0 && k > 0 ? wait : 0);
      const move = physicalLetter(frame, x);
      return move.endsWith("2") ? [{ move: move[0], relativeMs: t }, { move: move[0], relativeMs: (t += 60) }] : [{ move, relativeMs: t }];
    })
  );
  return { id: "x", at: 0, src: "solve", pace: null, start, frame, moves, crossMs: 0, rotations: [], grip: () => null };
}

setDefaultTimeout(60_000);

describe("the demonstration", () => {
  test("a good own F2L is shown turn for turn, at the own speed", () => {
    for (const start of starts) {
      const example = orders.get(start)!;
      const d = demoOf(raw(start, example), example)!;
      expect(d.from).toBe("own");
      expect(d.tokens).toEqual(example.flatMap((p) => p.tokens));
      expect(Math.abs(d.beatMs - BEAT)).toBeLessThanOrEqual(60);
      expect(checks.f2lSolved(applyMoves(view(d.start, FRAMES[d.frameId]), d.tokens.join(" ")))).toBe(true);
    }
  });

  test("turns for nothing are not repeated", () => {
    const start = starts[0];
    const example = orders.get(start)!;
    const lost = [example[0], { tokens: ["R", "U", "R'", "U'", "R", "U", "R'", "U'", "R", "U", "R'", "U'", "R", "U", "R'", "U'", "R", "U", "R'", "U'", "R", "U", "R'", "U'", ...example[1].tokens] }, ...example.slice(2)];
    const d = demoOf(raw(start, lost), example)!;
    expect(d.from).not.toBe("own");
    expect(d.tokens.length).toBeLessThanOrEqual(example.flatMap((p) => p.tokens).length + 4);
    expect(checks.f2lSolved(applyMoves(view(d.start, FRAMES[d.frameId]), d.tokens.join(" ")))).toBe(true);
  });

  test("the top turned on in two goes is one turn without the stop", () => {
    const start = starts.find((s) => orders.get(s)!.some((p) => p.tokens[0] === "U2"))!;
    const example = orders.get(start)!;
    const d = demoOf(raw(start, example.map((p) => (p.tokens[0] === "U2" ? { tokens: ["U'", "U'", ...p.tokens.slice(1)] } : p))), example)!;
    d.pairs.forEach((p) => d.tokens.slice(p.from + 1, p.to).forEach((t, i) => expect(t[0]).not.toBe(d.tokens[p.from + i][0])));
    expect(checks.f2lSolved(applyMoves(view(d.start, FRAMES[d.frameId]), d.tokens.join(" ")))).toBe(true);
  });

  test("the next pair lights up before the one before it is in, and from then on that one is a plain insert or stays joined", () => {
    for (const start of starts) {
      const example = orders.get(start)!;
      const d = demoOf(raw(start, example), example)!;
      const v0 = view(d.start, FRAMES[d.frameId]);
      d.pairs.forEach((p, i) => {
        expect(p.free).toBeGreaterThanOrEqual(p.from);
        expect(p.free).toBeLessThanOrEqual(p.to - Math.min(3, p.to - p.from));
        if (p.to - p.free > 3) for (let n = p.free; n <= p.to; n++) expect(together(applyMoves(v0, d.tokens.slice(0, n).join(" ")), p.slot)).toBe(true);
        if (i + 1 < d.pairs.length) expect(watchedAt(d, p.to)).toBeGreaterThan(i);
      });
      expect(watchedAt(d, d.tokens.length)).toBe(d.pairs.length - 1);
      expect(aheadMs(d)).toHaveLength(d.pairs.length - 1);
      expect(Math.min(...aheadMs(d))).toBeGreaterThan(0);
    }
  });

  test("joined: also while it goes in, and never with the wrong colours", () => {
    const solved = solvedState();
    const before = applyMoves(solved, invert(parseAlg("U R U' R'")));
    expect(together(solved, "FR")).toBe(true);
    expect(together(before, "FR")).toBe(true);
    expect(freeAfter(before, "FR", ["U", "R", "U'", "R'"])).toBe(0);
    // corner over its slot, edge to the side: apart until it is taken along
    const apart = applyMoves(solved, invert(parseAlg("R U R'")));
    expect(together(apart, "FR")).toBe(false);
    expect(freeAfter(apart, "FR", ["R", "U", "R'"])).toBe(0);
    expect(together(applyMove(solved, parseAlg("R")[0]), "FR")).toBe(true);
  });

  test("one pair is in colour, the five stickers of its two pieces", () => {
    const example = orders.get(starts[1])!;
    const d = demoOf(raw(starts[1], example), example)!;
    d.pairs.forEach((_, i) => expect([...demoMask(d, i)].filter((x) => MASK_STATES[x] === "regular")).toHaveLength(5));
  });
});

test("begins at a speed the eyes can follow, never faster than the own one", () => {
  const example = orders.get(starts[1])!;
  const at = (beatMs: number) => followable({ ...demoOf(raw(starts[1], example), example)!, beatMs });
  expect(at(600)).toBe(1);
  expect(at(60)).toBeLessThan(1);
  expect(at(20)).toBe(0.3);
});

describe("the waits", () => {
  test("are the stops before the pairs, and none in the demonstration", () => {
    const start = starts.find((s) => orders.get(s)!.length === 4)!;
    const example = orders.get(start)!;
    expect(example).toHaveLength(4);
    const slow = waitsOf(raw(start, example, 1000), BEAT)!;
    const none = waitsOf(raw(start, example, 0), BEAT)!;
    expect(Math.min(...slow.before)).toBeGreaterThan(900);
    expect(Math.max(...none.before)).toBeLessThan(100);
    const line = lineOf(slow);
    expect(line.filter((p) => p.pair === null)).toHaveLength(3);
    line.slice(1).forEach((p, i) => expect(p.from).toBe(line[i].to));
    expect(lineOf(waitsOfDemo(demoOf(raw(start, example), example)!)).map((p) => p.pair)).toEqual([0, 1, 2, 3]);
  });
  test("a pair that was in with the cross is no pair that went in together with another", () => {
    const start = starts.find((s) => orders.get(s)!.length === 4)!;
    const example = orders.get(start)!;
    const later = applyMoves(start, example[0].tokens.map((t) => physicalLetter(frame, t)).join(" "));
    const w = waitsOf(raw(later, example.slice(1), 1000), BEAT)!;
    expect(w.before).toHaveLength(2);
    expect(Math.min(...w.before)).toBeGreaterThan(900);
    expect(lineOf(w).filter((p) => p.pair === null)).toHaveLength(2);
  });
  test("say nothing before three tries, and nothing from one good one", () => {
    const w = (ms: number): Waits => ({ before: [ms, ms, ms], at: [], ends: [] });
    expect(changed(w(1000), [w(0), w(0)])).toBeNull();
    expect(changed(w(1000), [w(900), w(900), w(100)])).toBe("same");
    expect(changed(w(1000), [w(900), w(300), w(100)])).toBe("shorter");
    // hardly any to begin with
    expect(changed(w(150), [w(0), w(0), w(0)])).toBe("same");
  });
});

test("seen from the side where the pieces to look for are in sight", () => {
  let behind = 0;
  let pairs = 0;
  for (const start of starts) {
    const d = demoOf(raw(start, orders.get(start)!), orders.get(start)!)!;
    const v0 = view(d.start, FRAMES[d.frameId]);
    const unseen = d.side === "left" ? "BR" : "BL";
    d.pairs.forEach((p, i) => {
      const at = Array.from({ length: p.from - (i ? d.pairs[i - 1].free : 0) + 1 }, (_, n) => piecesOf(applyMoves(v0, d.tokens.slice(0, p.from - n).join(" ")), p.slot));
      expect(p.behind).toBe(at.some((x) => x.corner === unseen || x.edge === unseen));
      pairs++;
      if (p.behind) behind++;
    });
  }
  expect(behind).toBeLessThan(pairs / 4);
});
