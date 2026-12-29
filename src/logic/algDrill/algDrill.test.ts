import { describe, expect, test } from "bun:test";
import { FACES, FRAMES, type Frame, IDENTITY_FRAME, applyMoves, frameFor, isSolved, parseAlg, solvedState, toFaceTurns, formatMove, transformMoves } from "@wodzik/cubecore/core";
import { SKINS } from "@wodzik/cubecore/skin";
import { buildCaseSetupAlg } from "../moveParser";
import { followHold, heldMove, holdAfter, skinAsHeld, withoutUndone } from "./hold";
import { isRealPart, partAround, partText, readTurns, tokensOf, turnNumber, withoutOldGaps } from "./turns";
import { slowTurn, toPractise } from "./slowTurn";
import { MIN_TRIES, type WeakTurn, weakTurn } from "./weakTurn";

const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
const WHITE_DOWN = frameFor("U", "F");
/** What the cube reports when the algorithm is done held in `frame`. */
const reported = (alg: string, frame: Frame) => transformMoves(toFaceTurns(alg).moves, frame).map(formatMove);

describe("hold", () => {
  test("letters are the holder's", () => {
    const moves = reported(T, WHITE_DOWN);
    expect(moves[0]).not.toBe("R");
    expect(moves.map((m) => heldMove(m, WHITE_DOWN)).join(" ")).toBe(T);
  });
  test("turns taken back are gone", () => {
    expect(withoutUndone(["F", "F'", "R"])).toEqual(["R"]);
    expect(withoutUndone(["U", "U", "R"])).toEqual(["U2", "R"]);
    expect(withoutUndone(["R", "F", "F", "F", "F", "R'"])).toEqual([]);
  });
  test("any front side is found at the first turn", () => {
    for (const f of FRAMES.filter((x) => x.face.D === "U")) {
      const hold = followHold({ notation: T, moves: reported(T, f).slice(0, 1), current: WHITE_DOWN, proved: false });
      expect(hold.id).toBe(f.id);
    }
  });
  test("one wrong turn does not change a proved hold", () => {
    for (const face of FACES.filter((f) => f !== "R")) {
      const moves = [reported(face, WHITE_DOWN)[0]];
      expect(followHold({ notation: T, moves, current: WHITE_DOWN, proved: true }).id).toBe(WHITE_DOWN.id);
    }
  });
  test("a wrong first turn taken back finds its way home", () => {
    const wrong = reported("F", WHITE_DOWN);
    const lost = followHold({ notation: T, moves: wrong, current: WHITE_DOWN, proved: false });
    const back = followHold({ notation: T, moves: [...wrong, ...reported("F'", WHITE_DOWN), ...reported("R", WHITE_DOWN)], current: lost, proved: false });
    expect(back.id).toBe(WHITE_DOWN.id);
  });
  test("another colour on top needs four turns", () => {
    const moves = reported(T, IDENTITY_FRAME);
    const ask = (n: number) => followHold({ notation: T, moves: moves.slice(0, n), current: WHITE_DOWN, proved: true });
    expect(ask(3).face.D).toBe("U");
    expect(ask(4).id).toBe(IDENTITY_FRAME.id);
  });
  test("an algorithm that ends turned: the next hold is expected", () => {
    const alg = "R U R' y R U R'";
    const after = holdAfter(alg, WHITE_DOWN);
    expect(after.id).not.toBe(WHITE_DOWN.id);
    expect(after.face.D).toBe("U");
    expect(followHold({ notation: T, moves: reported(T, after).slice(0, 1), current: WHITE_DOWN, proved: true, likely: [after] }).id).toBe(after.id);
    // done in one go: the end of one, held as its last turns were
    expect(holdAfter(T, WHITE_DOWN).id).toBe(WHITE_DOWN.id);
  });
  test("the painted cube shows the holder's colours", () => {
    const skin = SKINS[Object.keys(SKINS)[0] as keyof typeof SKINS];
    const held = skinAsHeld(skin, WHITE_DOWN);
    const at = (f: string) => FACES.indexOf(f as (typeof FACES)[number]);
    expect(held.stickers.colors[at("U")]).toBe(skin.stickers.colors[at("D")]);
    expect(held.stickers.colors[at("F")]).toBe(skin.stickers.colors[at("F")]);
    expect(held.stickers.colors[at("R")]).toBe(skin.stickers.colors[at("L")]);
  });
});

const timed = (alg: string, gap = 100, slow: Record<number, number> = {}) => {
  let at = 0;
  return tokensOf(alg).map((move, i) => ({ move, at: (at += slow[i] ?? gap) }));
};

describe("reading a try", () => {
  test("clean", () => expect(readTurns(T, timed(T))).toEqual({ of: 14, gaps: [0, ...Array(13).fill(100)] }));
  test("a half turn as two quarters is one place", () => expect(readTurns(T, timed(T.replace("R2", "R R")))).toEqual({ of: 14, gaps: [0, ...Array(13).fill(100)] }));
  test("a wrong turn: the one that was due", () => {
    expect(readTurns(T, timed("R U R' U' R' F R2 U' R' U U' U' R U R' F'"))).toEqual({ of: 14, slip: 9 });
  });
  test("a stop", () => {
    expect(readTurns(T, timed(T, 100, { 6: 700 }))).toMatchObject({ of: 14, stall: 6 });
    expect(readTurns(T, timed(T, 300, { 6: 500 }))!.stall).toBeUndefined();
  });
  test("slices count as written", () => {
    const h = "M2 U M2 U2 M2 U M2";
    const moves = toFaceTurns(h).moves.map((m, i) => ({ move: formatMove(m), at: i * 100 }));
    expect(readTurns(h, moves)).toMatchObject({ of: 7 });
    expect(readTurns(h, moves)!.slip).toBeUndefined();
    expect(readTurns(h, moves)!.gaps).toHaveLength(7);
  });
});

describe("the part around a turn", () => {
  const t = tokensOf(T);
  test("two before, two after", () => {
    expect(partAround(t, 6)).toEqual({ from: 4, to: 8 });
    expect(partAround(t, 0)).toEqual({ from: 0, to: 2 });
    expect(partAround(t, 13)).toEqual({ from: 11, to: 13 });
  });
  test("rotations are not counted", () => {
    const x = tokensOf("x R' U R' D2 R U' R' D2 R2 x'");
    expect(partAround(x, 1)).toEqual({ from: 1, to: 3 });
    expect(turnNumber(x, 1)).toBe(1);
    expect(partAround(tokensOf("R U y R' F R"), 1)).toEqual({ from: 0, to: 4 });
  });
  test("a short algorithm has no part", () => {
    const s = tokensOf("R U R' U' R");
    expect(isRealPart(s, partAround(s, 2))).toBe(false);
    expect(isRealPart(t, partAround(t, 6))).toBe(true);
  });
  test("the cube before the part, the part and the rest end solved", () => {
    for (const alg of [T, "x R' U R' D2 R U' R' D2 R2 x'", "R U R' y' R2 u' R U' R' U R' u R2"]) {
      const tokens = tokensOf(alg);
      const { toTheEnd } = partText(tokens, partAround(tokens, 5));
      const state = applyMoves(applyMoves(solvedState(), parseAlg(buildCaseSetupAlg(toTheEnd))), parseAlg(toTheEnd));
      expect(isSolved(state)).toBe(true);
    }
  });
});

describe("the slow turn", () => {
  const t = tokensOf(T);
  const played = (n: number, slow: (k: number) => Record<number, number>) => Array.from({ length: n }, (_, k) => readTurns(T, timed(T, 130 + (k % 3) * 10, slow(k)))!);
  test("the planted one is named, with how long it takes", () => {
    const s = slowTurn(played(6, () => ({ 9: 420 })), t);
    expect(s).toMatchObject({ state: "slow", at: 9, tries: 6 });
    if (s.state === "slow") expect(s.gaps[9]).toBe(420);
    // the turns offered for practice alone: around that one; around a slip instead, when there is one; none while the solves are read
    expect(toPractise(t, { state: "clear" } as WeakTurn, s)).toEqual({ part: partAround(t, 9), at: 9 });
    expect(toPractise(t, { state: "slip", at: 3 } as WeakTurn, s)?.at).toBe(3);
    expect(toPractise(t, { state: "spread" } as WeakTurn, s)).toBeNull();
    expect(toPractise(t, null, s)).toBeNull();
  });
  test("even; one long gap once; a half turn a little longer: nothing stands out", () => {
    expect(slowTurn(played(6, () => ({})), t).state).toBe("even");
    expect(slowTurn(played(6, (k): Record<number, number> => (k === 2 ? { 9: 900 } : {})), t).state).toBe("even");
    expect(slowTurn(played(6, () => ({ 6: 230 })), t).state).toBe("even");
  });
  test("few tries, tries with a wrong turn, another algorithm: nothing", () => {
    expect(slowTurn(played(4, () => ({ 9: 420 })), t)).toEqual({ state: "few", have: 4, need: 5 });
    const wrong = readTurns(T, timed("R U R' U' R' F R2 U' R' U U' U' R U R' F'"))!;
    expect(wrong.gaps).toBeUndefined();
    expect(slowTurn(Array(9).fill(wrong), t).state).toBe("few");
    expect(slowTurn(played(9, () => ({})), t.slice(1)).state).toBe("few");
  });
  test("only the newest tries keep the time of every turn", () => {
    const tries = played(30, () => ({})).map((turns, i) => ({ i, turns }));
    const kept = withoutOldGaps(tries);
    expect(kept.map((x) => x.i)).toEqual(tries.map((x) => x.i));
    expect(kept.filter((x) => x.turns.gaps)).toHaveLength(20);
    expect(kept[0].turns).toEqual({ of: 14 });
  });
});

describe("the weak turn", () => {
  const clean = { of: 14 };
  const n = (k: number, t: object) => Array.from({ length: k }, () => ({ ...clean, ...t }));
  test("says nothing with few tries", () => {
    expect(weakTurn([...n(2, { slip: 6 }), ...n(3, {})], 14)).toEqual({ state: "few", have: 5, need: MIN_TRIES });
    expect(weakTurn([...n(3, { slip: 6 }), ...n(4, {})], 14)).toEqual({ state: "few", have: 7, need: MIN_TRIES });
    expect(weakTurn([1, 3, 6, 9].flatMap((slip) => n(1, { slip })), 14).state).toBe("few");
  });
  test("but three at one place, in half of the tries, are enough: with what was turned there in solves", () => {
    const wrong = { right: "R U R' U'", made: "U R U' R'" };
    expect(weakTurn([...n(1, {}), ...n(3, { slip: 3, wrong })], 14)).toEqual({ state: "slip", at: 3, times: 3, all: 3, tries: 4, wrong });
    // now this, now that: only the place
    expect(weakTurn(["U", "F", "L"].flatMap((made) => n(1, { slip: 3, wrong: { right: "R", made } })), 14)).toEqual({ state: "slip", at: 3, times: 3, all: 3, tries: 3 });
  });
  test("names the turn most go wrong at", () => {
    expect(weakTurn([...n(9, {}), ...n(4, { slip: 6 }), ...n(1, { slip: 2 })], 14)).toEqual({ state: "slip", at: 6, times: 4, all: 5, tries: 14 });
  });
  test("two slips at one place are not enough", () => {
    expect(weakTurn([...n(10, {}), ...n(2, { slip: 6 })], 14).state).toBe("clear");
  });
  test("spread", () => {
    expect(weakTurn([...n(6, {}), ...[1, 3, 6, 9].flatMap((slip) => n(1, { slip }))], 14)).toEqual({ state: "spread", times: 4, tries: 10 });
  });
  test("a stop, when nothing goes wrong", () => {
    expect(weakTurn([...n(5, {}), ...n(5, { stall: 7 })], 14)).toEqual({ state: "stall", at: 7, times: 5, all: 5, tries: 10 });
  });
  test("tries of another version of the algorithm do not count", () => {
    expect(weakTurn(n(12, { slip: 6 }), 13).state).toBe("few");
  });
  test("only the last 30", () => {
    expect(weakTurn([...n(20, { slip: 3 }), ...n(30, {})], 14)).toEqual({ state: "clear", tries: 30 });
  });
});
