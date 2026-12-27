import { describe, expect, test } from "bun:test";
import { applyMoves, FRAMES, IDENTITY_FRAME, parseAlg, solvedState, statesEqual, toFaceTurns, transformMoves, formatMove, type Frame, type State } from "@wodzik/cubecore/core";
import { followAgain, followPlanned, followStart, followTurn, followView, knownWay, type FollowCase, type FollowState } from "./followCube";
import { frameForBottom } from "./trainerCatalog";

/** White down, green front: how the user holds it. */
const HELD = frameForBottom("U");
const caseState = applyMoves(solvedState(), "R U F2 L' D B");
const kase = (tokens: string, frame: Frame = HELD): FollowCase => ({ caseState, frame, tokens: tokens.split(" ") });
/** What the cube reports for a turn named as held. */
const physical = (held: string, frame: Frame = HELD) => transformMoves(parseAlg(held), frame).map(formatMove);
const turnHeld = (s: FollowState, c: FollowCase, held: string) => physical(held, c.frame).reduce((x, t) => followTurn(x, c, t), s);
const atCase = (c: FollowCase) => followPlanned(followStart(), c, c.caseState, []);
const view = (s: FollowState, c: FollowCase) => followView(s.leg!, c.frame);

describe("following a solution", () => {
  test("one turn at a time, lettered as held, to the end", () => {
    const c = kase("R' D F");
    let s = atCase(c);
    expect(s.phase).toBe("solution");
    for (const [i, t] of c.tokens.entries()) {
      expect(view(s, c)).toMatchObject({ kind: "next", turn: t, token: i, done: i });
      s = turnHeld(s, c, t);
    }
    expect(s.phase).toBe("done");
    // turned on after the end: still done
    expect(turnHeld(s, c, "U").phase).toBe("done");
  });

  test("reaches the state the solution reaches, for every way of holding the cube", () => {
    for (const frame of FRAMES) {
      const c = kase("R U2 L' F", frame);
      let s = atCase(c);
      for (const t of c.tokens) {
        expect(view(s, c).turn).toBe(t);
        for (const q of t.endsWith("2") ? [t[0], t[0]] : [t]) s = turnHeld(s, c, q);
      }
      expect(s.phase).toBe("done");
      expect(statesEqual(applyMoves(caseState, s.leg!.turns.join(" ")), applyMoves(caseState, transformMoves(parseAlg("R U2 L' F"), frame)))).toBe(true);
    }
  });

  test("a half turn is two quarters, either way round, and says which half is left", () => {
    const c = kase("F2 U");
    for (const q of ["F", "F'"]) {
      let s = turnHeld(atCase(c), c, q);
      expect(view(s, c)).toMatchObject({ kind: "finish", turn: q, token: 0, done: 0 });
      s = turnHeld(s, c, q);
      expect(view(s, c)).toMatchObject({ kind: "next", turn: "U", token: 1, done: 1 });
    }
  });

  test("a half turn between two turns that cancel (R' L2 R): half of it is not wrong", () => {
    const c = kase("R' L2 R U2");
    for (const q of ["L", "L'"]) {
      let s = turnHeld(turnHeld(atCase(c), c, "R'"), c, q);
      expect(view(s, c)).toMatchObject({ kind: "finish", turn: q, token: 1, undo: [] });
      s = turnHeld(s, c, q);
      expect(view(s, c)).toMatchObject({ kind: "next", turn: "R", token: 2 });
      expect(turnHeld(turnHeld(s, c, "R"), c, "U2").leg!.turns.length).toBe(5);
    }
    // another turn there is as wrong as anywhere
    expect(view(turnHeld(turnHeld(atCase(c), c, "R'"), c, "U"), c)).toMatchObject({ kind: "undo", wrong: "U" });
  });

  test("a wrong turn shows itself and its way back; undone, the solution goes on", () => {
    const c = kase("R' D");
    let s = turnHeld(atCase(c), c, "U");
    expect(view(s, c)).toMatchObject({ kind: "undo", wrong: "U", turn: "U'", undo: ["U'"], token: 0 });
    s = turnHeld(s, c, "L");
    expect(view(s, c)).toMatchObject({ kind: "undo", wrong: "L", turn: "L'", undo: ["L'", "U'"] });
    s = turnHeld(turnHeld(s, c, "L'"), c, "U'");
    expect(view(s, c)).toMatchObject({ kind: "next", turn: "R'" });
  });

  test("the right face the wrong way: back first, not back and on in one", () => {
    const c = kase("R' D");
    expect(view(turnHeld(atCase(c), c, "R"), c)).toMatchObject({ kind: "undo", wrong: "R", turn: "R'" });
    // too far
    const s = turnHeld(turnHeld(atCase(c), c, "R'"), c, "R'");
    expect(view(s, c)).toMatchObject({ kind: "undo", wrong: "R'", turn: "R", done: 1 });
  });

  test("turns on one axis in any order", () => {
    const c = kase("R L' U");
    let s = turnHeld(atCase(c), c, "L'");
    expect(view(s, c)).toMatchObject({ kind: "next", turn: "R", status: ["current", "done", "todo"] });
    s = turnHeld(s, c, "R");
    expect(view(s, c)).toMatchObject({ kind: "next", turn: "U" });
  });

  test("two half turns on one axis, interleaved: names the half still open", () => {
    const c = kase("R2 L2 U");
    let s = atCase(c);
    for (const q of ["R", "L", "L"]) s = turnHeld(s, c, q);
    expect(view(s, c)).toMatchObject({ kind: "finish", turn: "R" });
    s = turnHeld(s, c, "R");
    expect(view(s, c)).toMatchObject({ kind: "next", turn: "U" });
  });

  test("a rotation in the algorithm: later turns are named for the new grip", () => {
    const c = kase("R y R U'", IDENTITY_FRAME);
    let s = atCase(c);
    // toFaceTurns: what the cube reports for the whole thing
    const reported = toFaceTurns("R y R U'").moves.map(formatMove);
    expect(reported).toHaveLength(3);
    s = followTurn(s, c, reported[0]);
    expect(view(s, c)).toMatchObject({ kind: "next", turn: "R", token: 2 });
    // slip while held rotated: named as held then
    const slip = followTurn(s, c, "U");
    expect(view(slip, c)).toMatchObject({ kind: "undo", wrong: "U", turn: "U'" });
    s = followTurn(followTurn(s, c, reported[1]), c, reported[2]);
    expect(s.phase).toBe("done");
  });
});

describe("the way to the case", () => {
  const c = kase("R' D");
  const from = applyMoves(caseState, "U' R'");

  test("planned from where the cube is, then the solution starts by itself", () => {
    let s = followPlanned(followStart(), c, from, parseAlg("R U"));
    expect(s.phase).toBe("setup");
    expect(s.leg!.tokens).toEqual(["L", "D"]); // physical R U, held with white down and green in front
    s = followTurn(followTurn(s, c, "R"), c, "U");
    expect(s.phase).toBe("solution");
    expect(view(s, c)).toMatchObject({ kind: "next", turn: "R'" });
  });

  test("a slip is undone; a long one gets a new way", () => {
    let s = followPlanned(followStart(), c, from, parseAlg("R U"));
    for (const t of ["F", "L", "D"]) s = followTurn(s, c, t);
    expect(view(s, c).undo).toHaveLength(3);
    s = followTurn(s, c, "B");
    expect(s).toMatchObject({ phase: "planning", leg: null });
  });

  test("again: what was turned since the case, undone", () => {
    let s = turnHeld(turnHeld(atCase(c), c, "R'"), c, "D");
    expect(s.phase).toBe("done");
    s = turnHeld(s, c, "U"); // fiddled with afterwards
    s = followAgain(s);
    const cube = applyMoves(caseState, s.sinceCase!.join(" "));
    const way = knownWay(c, cube, s.sinceCase)!;
    expect(way.map(formatMove)).toEqual(physical("U' D' R"));
    s = followPlanned(s, c, cube, way);
    for (const m of way) s = followTurn(s, c, formatMove(m));
    expect(s.phase).toBe("solution");
    expect(s.sinceCase).toEqual([]);
  });

  test("turns still made while the way is worked out are counted", () => {
    let s = followAgain(turnHeld(atCase(c), c, "R'"));
    s = turnHeld(s, c, "U");
    const cube: State = applyMoves(caseState, s.sinceCase!.join(" "));
    expect(knownWay(c, cube, s.sinceCase)).toHaveLength(2);
  });

  test("the known way is only used when it's true and short", () => {
    expect(knownWay(c, from, ["F"])).toBeNull();
    expect(knownWay(c, from, null)).toBeNull();
    expect(knownWay(c, caseState, null)).toEqual([]);
    const long = Array.from({ length: 16 }, (_, i) => "RUFLDB"[i % 6]);
    expect(knownWay(c, applyMoves(caseState, long.join(" ")), long)).toBeNull();
    // the cube's state was reset: what we counted is worthless
    expect(followAgain({ ...followStart(["R"]) }, true).sinceCase).toBeNull();
  });

  test("nothing to solve: done at once", () => {
    const none: FollowCase = { ...c, tokens: [] };
    expect(followPlanned(followStart(), none, caseState, []).phase).toBe("done");
  });
});
