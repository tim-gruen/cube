import { describe, expect, test } from "bun:test";
import { type State, applyMove, applyMoves, checks, parseAlg, solvedState, view } from "@wodzik/cubecore/core";
import { goodWay } from "../../services/f2lPatterns";

import { frameForBottom } from "../trainerCatalog";
import { physicalAlg } from "../insights/held";
import { F2L_WAYS } from "../f2lPatterns/cases";
import { solves } from "../f2lPatterns/good";
import { RIGHT, type Run, askHelp, caseTask, startRun, target, turn, viewOfLeg } from "./run";

const frame = frameForBottom("U");
/** Always the first of a choice. */
const first = () => 0;
interface Hand {
  run: Run;
  cube: State;
}
function make(h: Hand, physical: string): Hand {
  let { run, cube } = h;
  for (const m of physical.split(" ").filter(Boolean)) {
    const list = m.endsWith("2") ? [m[0], m[0]] : [m];
    for (const q of list) {
      cube = applyMove(cube, parseAlg(q)[0]);
      run = turn(run, cube, q, 0, first);
    }
  }
  return { run, cube };
}
/** Whatever is shown, turn by turn. */
function follow(h: Hand): Hand {
  const phase = h.run.phase;
  for (let i = 0; i < 60 && h.run.phase === phase; i++) {
    const v = viewOfLeg(h.run)!;
    h = make(h, physicalAlg(v.frame, v.turn!));
  }
  return h;
}
const task = (id: string, slot: checks.Slot) => caseTask(frame, id, slot, goodWay, first)!;
const start = (id: string, slot: checks.Slot, isTest = false): Hand => ({ run: startRun(task(id, slot), solvedState(), isTest, first), cube: solvedState() });

test("every case in every slot has a short way there, which is not the answer backwards where there is another", () => {
  let other = 0;
  for (const id of Object.keys(F2L_WAYS.FR))
    for (const slot of checks.SLOTS) {
      const t = task(id, slot);
      expect(t).not.toBeNull();
      const h = follow(start(id, slot));
      expect(h.run.phase).toBe("shown");
      expect(h.run.tries).toBe(0);
      expect(solves(view(h.run.from!, frame), slot, t.way.tokens)).toBe(true);
      expect(t.setups.every((s) => s.split(" ").length <= t.way.tokens.length + 2)).toBe(true);
      if (t.setups[0] !== t.way.tokens.join(" ")) other++;
    }
  expect(other).toBeGreaterThan(80);
});

describe("a lesson", () => {
  test("shown once, then twice without, and on", () => {
    let h = follow(start("F2L 25", "FR"));
    h = follow(h);
    expect(h.run.right).toBe(1);
    expect(h.run.phase).toBe("setup");
    for (let k = 2; k <= RIGHT; k++) {
      h = follow(h);
      expect(h.run.phase).toBe("alone");
      expect(h.run.leg).toBeNull();
      h = make(h, physicalAlg(frame, h.run.task.way.tokens.join(" ")));
      expect(h.run.right).toBe(k);
    }
    expect(h.run.phase).toBe("done");
  });
  test("too many turns do not count, and it is shown again", () => {
    let h = follow(follow(follow(start("F2L 25", "FR"))));
    expect(h.run.phase).toBe("alone");
    h = make(h, "D D' D D' D D'"); // six for nothing (the top is D here)
    h = make(h, physicalAlg(frame, `U U' R U R' U' R U R' U' ${h.run.task.way.tokens.join(" ")}`));
    expect(h.run.right).toBe(1);
  });
  test("asking for help shows it, asking again ends it", () => {
    const h = follow(follow(follow(start("F2L 25", "FR"))));
    const asked = askHelp(make(h, physicalAlg(frame, "D D D D")).run, h.cube);
    expect(asked.last?.how).toBe("lost");
    expect(asked.last?.moves).toEqual([]);
    expect(asked.show).toBe(true);
    // the cube is still at the case: nothing to turn to get there
    expect(asked.phase).toBe("shown");
    const over = askHelp(asked, h.cube);
    expect(over.phase).toBe("done");
    expect(over.skipped).toBe(true);
  });
  test("lost in the middle: what was turned is taken back", () => {
    const h = make(follow(follow(follow(start("F2L 25", "FR")))), physicalAlg(frame, "R U F"));
    const asked = askHelp({ ...h.run, turned: [...h.run.turned, ...["U", "U", "U", "U"].map((move) => ({ move, t: 0 }))] }, h.cube);
    expect(asked.phase).toBe("setup");
    expect(asked.leg!.tokens).toEqual(["F'", "U'", "R'"]);
    expect(follow({ ...h, run: asked }).run.phase).toBe("shown");
  });
  test("a top layer turned on between two tries is a new way there, not a mistake", () => {
    let h = follow(follow(start("F2L 25", "FR")));
    expect(h.run.phase).toBe("setup");
    h = make(h, physicalAlg(frame, "U"));
    expect(h.run.phase).toBe("setup");
    expect(viewOfLeg(h.run)!.kind).not.toBe("undo");
    h = follow(h);
    expect(h.run.phase).toBe("alone");
  });
});

describe("a test", () => {
  test("solved well at once is enough", () => {
    let h = follow(start("F2L 25", "FR", true));
    expect(h.run.phase).toBe("alone");
    h = make(h, physicalAlg(frame, h.run.task.way.tokens.join(" ")));
    expect(h.run.phase).toBe("done");
    expect(h.run.last).toMatchObject({ how: "right", shown: false });
  });
  test("not known: it becomes a lesson", () => {
    const h = follow(start("F2L 25", "FR", true));
    const run = askHelp(h.run, h.cube);
    expect(run.need).toBe(RIGHT);
    expect(run.right).toBe(0);
    expect(run.show).toBe(true);
  });
});

test("from anywhere else the solver brings it to a position the way solves", () => {
  const run = startRun(task("F2L 25", "BL"), applyMoves(solvedState(), "R U F"), false, first);
  expect(run.phase).toBe("planning");
  expect(solves(view(target(run), frame), "BL", run.task.way.tokens)).toBe(true);
});
