import { describe, expect, it } from "bun:test";
import { applyMoves, faceletsOf, formatMove, solvedState, statesEqual } from "@wodzik/cubecore/core";
import { SimulatedCube, SmartCubeSession } from "@wodzik/cubecore/bluetooth";
import { guardTurns, HOLD_MS, turnsBetween } from "./turnGuard";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Private there: only a test needs to say something a cube would not. */
const emit = (cube: SimulatedCube, e: object) => (cube as unknown as { emit: (e: object) => void }).emit(e);
const settled = () => wait(HOLD_MS + 40);

/** A cube whose messages can be lost and sent again, and what the page hears. */
function rig(options: ConstructorParameters<typeof SimulatedCube>[0] = {}) {
  const cube = new SimulatedCube(options);
  const session = guardTurns(new SmartCubeSession(cube));
  const turns: string[] = [];
  const jumps: string[] = [];
  session.on("move", (e) => turns.push(formatMove(e.move)));
  session.on("state", (e) => e.reason !== "move" && jumps.push(e.reason));
  cube.sendCommand({ type: "REQUEST_FACELETS" });
  const lose = (move: string) => cube.setStateSilently(applyMoves((cube as unknown as { state: Uint8Array }).state, move));
  const again = (move: string) => emit(cube, { type: "MOVE", timestamp: performance.now(), face: 0, direction: 0, move, localTimestamp: null, cubeTimestamp: null });
  const report = () => cube.sendCommand({ type: "REQUEST_FACELETS" });
  const inStep = () => statesEqual(session.state, (cube as unknown as { state: Uint8Array }).state);
  return { cube, session, turns, jumps, lose, again, report, inStep };
}

describe("turnsBetween", () => {
  it("finds one and two quarter turns, nothing further", () => {
    const s = solvedState();
    const names = (alg: string) => turnsBetween(s, applyMoves(s, alg))?.map((m) => formatMove(m)).join(" ") ?? null;
    expect(names("R")).toBe("R");
    expect(names("U F'")).toBe("U F'");
    expect(turnsBetween(s, applyMoves(s, "D2"))).toHaveLength(2);
    expect(names("R U F")).toBeNull();
    expect(turnsBetween(s, s)).toBeNull();
  });
});

describe("a turn that got lost", () => {
  it("sent again after the report: one turn, no jump", async () => {
    const r = rig();
    r.cube.turn("R");
    r.lose("U");
    r.report();
    await wait(60);
    r.again("U");
    await settled();
    expect(r.turns).toEqual(["R", "U"]);
    expect(r.jumps).toEqual([]);
    expect(r.inStep()).toBe(true);
  });
  it("sent again much later: given at once, not counted twice", async () => {
    const r = rig();
    r.lose("U");
    r.report();
    await settled();
    expect(r.turns).toEqual(["U"]);
    r.again("U");
    r.cube.turn("F");
    r.report();
    await settled();
    expect(r.turns).toEqual(["U", "F"]);
    expect(r.jumps).toEqual([]);
    expect(r.inStep()).toBe(true);
  });
  it("never sent again: the turns after it come behind it", async () => {
    const r = rig();
    r.lose("L'");
    r.report();
    r.cube.turn("B D");
    await settled();
    expect(r.turns).toEqual(["L'", "B", "D"]);
    expect(r.jumps).toEqual([]);
    expect(r.inStep()).toBe(true);
  });
  it("the same turn made twice after a lost one stays two", async () => {
    const r = rig();
    r.lose("U");
    r.report();
    await settled();
    r.cube.turn("U");
    expect(r.turns).toEqual(["U", "U"]);
    expect(r.inStep()).toBe(true);
  });
  it("two lost at once", async () => {
    const r = rig();
    r.lose("U R");
    r.report();
    await settled();
    expect(r.turns).toEqual(["U", "R"]);
    expect(r.inStep()).toBe(true);
  });
});

describe("what is not a lost turn goes through as before", () => {
  it("the first report, and a cube somewhere else", async () => {
    const r = rig();
    r.lose("R U F D L B");
    r.report();
    expect(r.jumps).toEqual(["facelets"]);
    expect(r.inStep()).toBe(true);
  });
  it("Mark as solved, with a turn lost before it, on a cube that can and one that cannot reset", async () => {
    for (const canReset of [true, false]) {
      const r = rig({ canReset });
      r.lose("U");
      r.session.markSolved();
      await settled();
      expect(statesEqual(r.session.state, solvedState())).toBe(true);
      r.cube.turn("R");
      r.report();
      await settled();
      expect(statesEqual(r.session.state, applyMoves(solvedState(), "R"))).toBe(true);
      expect(r.turns).toEqual(["R"]);
    }
  });
  it("a report from just before the last turn is left out", async () => {
    const r = rig();
    const old = faceletsOf(solvedState());
    r.cube.turn("R");
    emit(r.cube, { type: "FACELETS", timestamp: performance.now(), facelets: old });
    await settled();
    expect(r.turns).toEqual(["R"]);
    expect(r.inStep()).toBe(true);
  });
  it("a report from several fast turns ago is left out too", async () => {
    for (const [first, rest] of [["R", "U F"], ["R", "U F L"]]) {
      const r = rig();
      r.cube.turn(first);
      const old = faceletsOf(applyMoves(solvedState(), first));
      r.cube.turn(rest);
      emit(r.cube, { type: "FACELETS", timestamp: performance.now(), facelets: old });
      await settled();
      expect(r.turns).toEqual([first, ...rest.split(" ")]);
      expect(r.jumps).toEqual([]);
      expect(r.inStep()).toBe(true);
    }
  });
  it("a cube that reports after every turn", async () => {
    const r = rig({ faceletsOnMove: true });
    r.cube.turn("R U R' U' F2");
    await settled();
    expect(r.turns).toHaveLength(6);
    expect(r.jumps).toEqual([]);
  });
});
