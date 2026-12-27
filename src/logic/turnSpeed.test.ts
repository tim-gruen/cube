import { describe, expect, it, setDefaultTimeout } from "bun:test";
import type { SolveRecord } from "../types/solve";
import type { TrainerAttempt } from "../types/trainer";
import { syntheticHistory } from "../testing/syntheticHistory";
import { type Habits, withHabits } from "../testing/turningHabits";
import { frameForBottom } from "./trainerCatalog";
import { analyse, evenGaps, readSolve, sequenceTimes, turnSpeed } from "./turnSpeed";

setDefaultTimeout(60_000);

const histories = new Map<string, SolveRecord[]>();
const history = (solves: number, seed: number) => {
  const key = `${solves} ${seed}`;
  if (!histories.has(key)) histories.set(key, syntheticHistory({ solves, seed }).solves);
  return histories.get(key)!;
};
const turned = (solves: number, seed: number, habits: Habits = {}) => withHabits(history(solves, seed), { seed, ...habits }).solves;
const found = (solves: readonly SolveRecord[]) => turnSpeed(solves).slow.map((s) => s.sequence.join(" "));
/** Times changed: `extra` ms before raw move i. */
const delayed = (s: SolveRecord, extra: (i: number) => number): SolveRecord => {
  let shift = 0;
  return { ...s, moves: s.moves.map((m, i) => ({ ...m, relativeMs: m.relativeMs + (shift += extra(i)) })) };
};

describe("turnSpeed: silent when there is nothing", () => {
  it("a solver whose turns all take the same, and one who turns as the model expects", () => {
    for (let seed = 1; seed <= 6; seed++)
      for (const model of [false, true]) expect(found(turned(200, seed, { model }))).toEqual([]);
  });

  it("people's own small differences: what is named really is slow for them", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { solves, factors } = withHabits(history(200, seed), { seed, model: true, own: 0.08 });
      for (const { sequence } of turnSpeed(solves).slow) expect(Math.max(...sequence.slice(1).map((m, i) => factors.get(`${sequence[i]} ${m}`)!))).toBeGreaterThan(1.09);
    }
  });

  it("too few solves", () => expect(found(turned(20, 1, { slow: { "U R'": 1.8 } }))).toEqual([]));

  it("stops to think are not turning: after the first U of an algorithm, and at random", () => {
    const solves = turned(200, 2).map((s) => {
      const starts = new Set(s.cfop.map((b) => b.moveIndex + 2));
      return delayed(s, (i) => (starts.has(i) ? 250 : i % 11 === 0 ? 700 : 0));
    });
    expect(found(solves)).toEqual([]);
  });

  it("slow while looking (pairs), quick in the algorithms: not the fingers", () => {
    const quick = turned(200, 1);
    const slow = turned(200, 1, { slow: { "U R'": 1.8 } });
    const mixed = slow.map((s, k) => {
      const from = s.cfop.find((b) => b.stage === "f2l-4")!.moveIndex;
      const q = quick[k].moves;
      return delayed(s, (i) => (i > from + 1 ? q[i].relativeMs - q[i - 1].relativeMs - (s.moves[i].relativeMs - s.moves[i - 1].relativeMs) : 0));
    });
    expect(found(slow)).toContain("U R'");
    expect(found(mixed)).toEqual([]);
  });

  it("slow only lately, or only once: not stable", () => {
    const slow = turned(200, 1, { slow: { "U R'": 1.8 } });
    const quick = turned(200, 1);
    expect(found(quick.map((s, i) => (i < 100 ? s : slow[i])))).toEqual([]);
  });
});

describe("turnSpeed: finds what is slow", () => {
  it("planted sequences, with how slow, how often and where", () => {
    for (const pair of ["R' F", "U' R", "U R'"]) {
      const solves = turned(200, 3, { model: true, slow: { [pair]: 1.8 } });
      const { slow, used } = turnSpeed(solves);
      expect(used).toBe(200);
      expect(slow.map((s) => s.sequence.join(" "))).toEqual([pair]);
      const [s] = slow;
      expect(s.slower).toBeGreaterThan(0.4);
      expect(s.slower).toBeLessThan(0.9);
      expect(s.measuredMs).toBeGreaterThan(s.expectedMs);
      expect(s.costPerSolveMs).toBeGreaterThan(15);
      expect(s.causes).toEqual(["fingertrick", "model"]);
      expect(s.evidence.length).toBe(5);
      for (const e of s.evidence) {
        const record = solves.find((x) => x.id === e.id)!;
        expect(e.to).toBeGreaterThan(e.from);
        expect(e.ms).toBeLessThan(record.timeMs);
      }
    }
  });

  it("also among a person's other differences, in most histories", () => {
    let hits = 0;
    for (let seed = 1; seed <= 6; seed++) if (found(turned(200, seed, { model: true, own: 0.08, slow: { "U' R": 1.6 } })).includes("U' R")) hits++;
    expect(hits).toBeGreaterThanOrEqual(5);
  });

  it("two cubes of different speed, and the drills of the last layer", () => {
    const solves = turned(200, 4, { slow: { "U' R": 1.8 } }).map((s, i) => (i % 2 ? s : { ...s, cube: "other", moves: s.moves.map((m) => ({ ...m, relativeMs: Math.round(m.relativeMs * 1.3) })) }));
    expect(found(solves)).toEqual(["U' R"]);
    const drills = solves.map((s): TrainerAttempt => {
      const from = s.cfop.find((b) => b.stage === "oll")!.moveIndex + 1;
      return { id: `drill-${s.id}`, type: "pll", face: "U", endedAt: s.endedAt, moves: s.moves.slice(from), startRotation: s.startRotation, rotations: [] } as unknown as TrainerAttempt;
    });
    const both = turnSpeed(solves, drills);
    expect(both.used).toBeGreaterThan(300);
    expect(both.slow[0].lastLayer).toBeGreaterThan(turnSpeed(solves).slow[0].lastLayer);
  });
});

describe("turnSpeed: one finger, a half turn in two goes, a longer sequence", () => {
  it("a turn that is late whatever comes before it", () => {
    for (const t of ["D'", "F"]) {
      const [first, ...rest] = turnSpeed(turned(200, 5, { model: true, slowTurn: { [t]: 1.7 } })).slow;
      expect(rest).toEqual([]);
      expect([first.kind, ...first.sequence]).toEqual(["turn", t]);
      expect(first.within.length).toBeGreaterThanOrEqual(3);
      expect(first.within.slice(1)).toContain(t);
    }
  });
  it("a half turn in two goes: the second quarter against the usual turn, however slow the half turns are to the model", () => {
    const { slow } = turnSpeed(turned(200, 6, { model: true, second: { U2: 230 } }));
    expect(slow.map((s) => [s.kind, ...s.sequence])).toEqual([["double", "U2"]]);
    expect(slow[0].measuredMs).toBeGreaterThan(200);
    expect(slow[0].within).toContain("U2");
    // one sweep of two fingers
    expect(turnSpeed(turned(200, 6, { model: true, second: { U2: 90 } })).slow).toEqual([]);
  });
  it("is practised in turns that come up around it, and can follow themselves", () => {
    const [s] = turnSpeed(turned(200, 3, { model: true, slow: { "U' R": 1.8 } })).slow;
    expect(` ${s.within.join(" ")} `).toContain(" U' R ");
    expect(s.within[0]).not.toBe(s.within.at(-1));
  });
  it("the user's own speed: about what a turn takes in their algorithms", () => {
    const solves = turned(200, 3, { model: true });
    const { profile } = turnSpeed(solves);
    const half = turnSpeed(solves.map((s) => ({ ...s, moves: s.moves.map((m) => ({ ...m, relativeMs: m.relativeMs * 2 })) }))).profile!;
    expect(half.middleMs / profile!.middleMs).toBeCloseTo(2, 1);
    const gaps = evenGaps(profile!, ["R", "U'", "R'"]);
    expect(gaps.length).toBe(2);
    for (const g of gaps) expect(g / profile!.middleMs).toBeWithin(0.6, 1.5);
  });
  it("without rotations: only where an algorithm says how it was held", () => {
    const solves = turned(200, 5, { model: true, slowTurn: { F: 1.8 } });
    const bare = solves.map((s) => ({ ...s, startRotation: undefined, rotations: undefined }));
    expect(turnSpeed(bare).used).toBe(0);
    const frame = frameForBottom("U").id;
    const read = bare.flatMap((s) => {
      const at = (stage: string) => s.cfop.find((b) => b.stage === stage)!.moveIndex;
      return readSolve(s, [{ from: at("f2l-4") + 1, to: at("pll"), frame }]) ?? [];
    });
    const held = analyse(read);
    expect(held.used).toBeGreaterThan(190);
    expect(held.slow.map((s) => s.sequence.join(" "))).toEqual(["F"]);
  });
});

describe("turnSpeed: leaves out what cannot be read", () => {
  const slow = () => turned(200, 3, { slow: { "U R'": 1.8 } });
  const used = (change: (s: SolveRecord) => SolveRecord) => turnSpeed(slow().map(change)).used;

  it("no rotations recorded, given up, not counted, another method", () => {
    expect(used((s) => ({ ...s, startRotation: undefined }))).toBe(0);
    expect(used((s) => ({ ...s, isDNF: true }))).toBe(0);
    expect(used((s) => ({ ...s, excluded: true }))).toBe(0);
    expect(used((s) => ({ ...s, method: "Roux" }))).toBe(0);
  });
  it("the grip does not have the cross below", () => expect(used((s) => ({ ...s, startRotation: "" }))).toBe(0));
  it("turns that came in packets have no times", () => {
    expect(used((s) => ({ ...s, moves: s.moves.map((m, i) => ({ ...m, relativeMs: s.moves[i - (i % 4)].relativeMs })) }))).toBe(0);
    // Now and then one: only those turns are lost.
    const some = slow().map((s) => ({ ...s, moves: s.moves.map((m, i) => (i % 17 === 0 && i ? { ...m, relativeMs: s.moves[i - 1].relativeMs } : m)) }));
    expect(found(some)).toEqual(["U R'"]);
  });
  it("letters follow the cube as it was turned", () => {
    // The same turns, held with another side in front from the first pair on: R is now another letter.
    const y = slow().map((s) => ({ ...s, rotations: [{ after: s.cfop.find((b) => b.stage === "cross")!.moveIndex + 1, t: 0, move: "y" }] }));
    expect(found(y)).not.toContain("U R'");
    expect(sequenceTimes(y).map((s) => s.sequence.join(" "))).toContain("U F'");
  });
  it("nothing at all", () => expect(turnSpeed([])).toEqual({ slow: [], profile: null, used: 0, given: 0 }));
});

it("sequenceTimes: every sequence, the furthest from the model first", () => {
  const list = sequenceTimes(turned(200, 3, { model: true, slow: { "U R'": 2.2 } }));
  expect(list[0].sequence.join(" ")).toContain("U R'");
  expect(list.length).toBeGreaterThan(50);
});
