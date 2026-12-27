import { describe, expect, it } from "bun:test";
import { applyMoves, faceletsOf, formatMove, solvedState, statesEqual } from "@wodzik/cubecore/core";
import { SimulatedCube, SmartCubeSession } from "@wodzik/cubecore/bluetooth";
import { awaitReport, guardTurns, HOLD_MS, stateReported, turnsBetween, wayBetween } from "./turnGuard";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Private there: only a test needs to say something a cube would not. */
const emit = (cube: SimulatedCube, e: object) => (cube as unknown as { emit: (e: object) => void }).emit(e);
const settled = () => wait(HOLD_MS + 40);

/** A cube whose messages can be lost and sent again, and what the page hears. */
function rig(options: ConstructorParameters<typeof SimulatedCube>[0] = {}, protocol = "simulated") {
  const cube = new SimulatedCube(options);
  Object.assign(cube, { protocol: { id: protocol, name: protocol } });
  const session = guardTurns(new SmartCubeSession(cube));
  const turns: string[] = [];
  const jumps: string[] = [];
  session.on("move", (e) => turns.push(formatMove(e.move)));
  session.on("state", (e) => e.reason !== "move" && jumps.push(e.reason));
  cube.sendCommand({ type: "REQUEST_FACELETS" });
  const lose = (move: string) => cube.setStateSilently(applyMoves((cube as unknown as { state: Uint8Array }).state, move));
  const again = (move: string) => emit(cube, { type: "MOVE", timestamp: performance.now(), face: 0, direction: 0, move, localTimestamp: null, cubeTimestamp: null });
  /** A turn the driver kept back: it has the time it came. */
  const keptBack = (move: string, came: number) => emit(cube, { type: "MOVE", timestamp: came, face: 0, direction: 0, move, localTimestamp: came, cubeTimestamp: null });
  const report = () => cube.sendCommand({ type: "REQUEST_FACELETS" });
  const inStep = () => statesEqual(session.state, (cube as unknown as { state: Uint8Array }).state);
  return { cube, session, turns, jumps, lose, again, keptBack, report, inStep };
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

describe("wayBetween", () => {
  it("finds up to six quarter turns, as made but for opposite sides and the direction of half turns", () => {
    const s = applyMoves(solvedState(), "R U2 F' L D B");
    for (const alg of ["R", "U F'", "R U F", "R U R' U'", "F R U R' U'", "B' D L U' F R"]) expect(wayBetween(s, applyMoves(s, alg))!.map((m) => formatMove(m)).join(" ")).toBe(alg);
    expect(wayBetween(s, applyMoves(s, "D2"))).toHaveLength(2);
    expect(wayBetween(s, applyMoves(s, "R U F D L B R U"))).toBeNull();
  });
});

describe("a turn that got lost", () => {
  it("a half turn sent again the other way round is still one half turn", async () => {
    for (const way of ["D", "D'"]) {
      const r = rig();
      r.lose(`${way} ${way}`);
      r.report();
      await settled();
      expect(r.turns).toHaveLength(2);
      r.again(way);
      r.again(way);
      r.cube.turn("F");
      expect(r.turns).toHaveLength(3);
      expect(r.inStep()).toBe(true);
    }
  });
  it("a GAN keeps back the turns after a lost one: given once, whenever they come", async () => {
    for (const late of [60, HOLD_MS + 200]) {
      const r = rig({}, "gan-gen4");
      r.cube.turn("B");
      r.lose("U R F' L");
      // before the report, however long that takes to be read
      const came = performance.now();
      await wait(2);
      r.report();
      await wait(late);
      r.again("U");
      for (const m of ["R", "F'", "L"]) r.keptBack(m, came);
      r.cube.turn("D");
      r.report();
      await settled();
      expect(r.turns).toEqual(["B", "U", "R", "F'", "L", "D"]);
      expect(r.jumps).toEqual([]);
      expect(r.inStep()).toBe(true);
    }
  });
  it("a cube that goes on after a lost turn: no turns are made up for the ones it is behind", async () => {
    const r = rig();
    r.lose("U");
    r.cube.turn("R F");
    r.report();
    await settled();
    expect(r.turns).toEqual(["R", "F"]);
    expect(r.jumps).toEqual(["facelets"]);
    expect(r.inStep()).toBe(true);
  });
  it("a new turn lost after the report is not taken for the one in it", async () => {
    const r = rig();
    r.lose("U");
    r.report();
    await settled();
    // sent with the next one, by a cube that starts counting at its report
    r.lose("U");
    r.again("U");
    r.report();
    r.cube.turn("R");
    await settled();
    expect(r.turns).toEqual(["U", "U", "R"]);
    expect(r.inStep()).toBe(true);
  });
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

describe("a cube that comes back", () => {
  it("is waited for until it has said where it is, but not for ever", async () => {
    const session = guardTurns(new SmartCubeSession(Object.assign(new SimulatedCube(), { sendCommand: async () => {} })));
    const cube = session as unknown as { connection: SimulatedCube };
    const from = performance.now();
    await awaitReport(session, 80);
    expect(performance.now() - from).toBeGreaterThan(70);
    expect(stateReported(session)).toBe(false);
    const state = applyMoves(solvedState(), "R U F");
    setTimeout(() => emit(cube.connection, { type: "FACELETS", timestamp: performance.now(), facelets: faceletsOf(state) }), 20);
    await awaitReport(session, 5000);
    expect(performance.now() - from).toBeLessThan(2000);
    expect(stateReported(session)).toBe(true);
    expect(statesEqual(session.state, state)).toBe(true);
  });
  it("is not waited for when it breaks off again", async () => {
    const session = guardTurns(new SmartCubeSession(Object.assign(new SimulatedCube(), { sendCommand: async () => {} })));
    const cube = session as unknown as { connection: SimulatedCube };
    const from = performance.now();
    setTimeout(() => emit(cube.connection, { type: "DISCONNECT", timestamp: performance.now() }), 20);
    await awaitReport(session, 3000);
    expect(performance.now() - from).toBeLessThan(1500);
  });
});

describe("what is not a lost turn goes through", () => {
  it("the first report, and a cube somewhere else", async () => {
    const r = rig();
    r.lose("R U F D L B");
    r.report();
    await settled();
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
