import "../testSetup";
import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { CUBIE_OF_FACELET, FACELETS, MASK_STATES, type Vec3, faceletAt } from "@wodzik/cubecore/core";
import { SLOT_TURN_DEG, type FocusKind, type Quat, focusMask, focusRule, slotColours, stepFocuses, turnedView } from "./stepFocus";
import { frameForBottom } from "./trainerCatalog";
import { solveCases } from "./solveCases";
import { computePairEfficiency } from "./insights/pairEfficiency";
import { factsFor, solves } from "./insights/testFixtures";
import type { Slot } from "./insights/types";

const WHITE_DOWN = frameForBottom("U");

/** Canonical stickers (not centres) per mask state. */
function count(kind: FocusKind, slot: Slot | null = null, before: Slot[] = []) {
  const rule = focusRule(kind, slot, before);
  const n: Record<string, number> = {};
  for (const f of FACELETS) {
    const c = CUBIE_OF_FACELET[f.index];
    if (c.kind === "center") continue;
    const s = rule(f, c);
    n[s] = (n[s] ?? 0) + 1;
  }
  return n;
}
/** State of the PHYSICAL sticker at `pos` facing `normal` (solved cube: home facelet = position). */
const stateAt = (mask: Uint8Array, pos: Vec3, normal: Vec3) => MASK_STATES[mask[faceletAt(pos, normal)]];
const UP: Vec3 = [0, 1, 0];
const DOWN: Vec3 = [0, -1, 0];
const FRONT: Vec3 = [0, 0, 1];

describe("focus masks: which pieces matter", () => {
  it("a pair: its corner and edge in colour, the cross and the pairs solved before it dimmed, the rest grey", () => {
    expect(count("pair", "FL", [])).toEqual({ regular: 5, dim: 8, ignored: 35 });
    expect(count("pair", "BR", ["FL", "FR"])).toEqual({ regular: 5, dim: 18, ignored: 25 });
    // white cross down, green front: the held FL pair is the white-green-red corner and the green-red edge
    const m = focusMask("pair", WHITE_DOWN, "FL", ["FR"]);
    expect(stateAt(m, [1, 1, 1], UP)).toBe("regular"); // UFR corner, its white sticker
    expect(stateAt(m, [1, 0, 1], FRONT)).toBe("regular"); // FR edge
    expect(stateAt(m, [0, 1, 1], UP)).toBe("dim"); // a white cross edge
    expect(stateAt(m, [-1, 1, 1], UP)).toBe("dim"); // the FR pair solved before (white-green-orange)
    expect(stateAt(m, [-1, 1, -1], UP)).toBe("ignored"); // another slot's corner
    expect(stateAt(m, [0, -1, 1], DOWN)).toBe("ignored"); // a yellow last-layer edge
    expect(stateAt(m, [0, 0, 1], FRONT)).toBe("regular"); // the green centre
  });

  it("the cross: its four edges", () => {
    expect(count("cross")).toEqual({ regular: 8, ignored: 40 });
    const m = focusMask("cross", WHITE_DOWN);
    expect(stateAt(m, [0, 1, 1], UP)).toBe("regular");
    expect(stateAt(m, [1, 0, 1], FRONT)).toBe("ignored");
  });

  it("OLL: only the top-facing stickers of the last layer; PLL: the whole last layer; F2L dimmed", () => {
    expect(count("oll")).toEqual({ regular: 8, ignored: 12, dim: 28 });
    expect(count("pll")).toEqual({ regular: 20, dim: 28 });
    const oll = focusMask("oll", WHITE_DOWN);
    expect(stateAt(oll, [0, -1, 1], DOWN)).toBe("regular"); // the yellow sticker of a last-layer edge
    expect(stateAt(oll, [0, -1, 1], FRONT)).toBe("ignored"); // its side sticker
    expect(stateAt(oll, [0, 1, 1], UP)).toBe("dim"); // the cross
    const pll = focusMask("pll", WHITE_DOWN);
    expect(stateAt(pll, [0, -1, 1], FRONT)).toBe("regular");
  });
});

describe("slot colours", () => {
  it("white cross down, green front", () => {
    expect(slotColours("FL", WHITE_DOWN)).toEqual(["green", "red"]);
    expect(slotColours("FR", WHITE_DOWN)).toEqual(["green", "orange"]);
    expect(slotColours("BL", WHITE_DOWN)).toEqual(["blue", "red"]);
    expect(slotColours("BR", WHITE_DOWN)).toEqual(["blue", "orange"]);
  });
  it("yellow cross down", () => {
    expect(slotColours("FR", frameForBottom("D"))).toEqual(["green", "red"]);
  });
});

describe("view turn per slot", () => {
  const rotate = (q: Quat, v: Vec3): number[] => {
    // v' = q v q*
    const { x, y, z, w } = q;
    const [vx, vy, vz] = v;
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)].map((n) => Math.round(n * 1e9) / 1e9 + 0);
  };
  const ID: Quat = { x: 0, y: 0, z: 0, w: 1 };
  const DIR: Record<Slot, Vec3> = { FR: [1, 0, 1], FL: [-1, 0, 1], BL: [-1, 0, -1], BR: [1, 0, -1] };

  it("turns each slot to the front-right, about the vertical axis only", () => {
    expect(SLOT_TURN_DEG).toEqual({ FR: 0, FL: 90, BL: 180, BR: -90 });
    for (const slot of ["FR", "FL", "BL", "BR"] as Slot[]) {
      const q = turnedView(ID, SLOT_TURN_DEG[slot]);
      expect(rotate(q, DIR[slot])).toEqual([1, 0, 1]);
      expect(rotate(q, [0, 1, 0])).toEqual([0, 1, 0]); // yellow stays on top
    }
  });
  it("no turn: the hold itself", () => {
    const hold: Quat = { x: 1, y: 0, z: 0, w: 0 };
    expect(turnedView(hold, 0)).toBe(hold);
  });
});

setDefaultTimeout(60_000); // the solver works for every pair, and other work may share the machine

describe("captions (fixture solve 13)", () => {
  const r = solves.s13;
  const facts = factsFor("s13");
  const cases = solveCases(r, "CFOP", r.cfop);

  it("names the step and its pieces", () => {
    const f = stepFocuses(r, r.cfop!, cases, computePairEfficiency(r, facts), facts.units);
    expect(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.caption]))).toEqual({
      cross: "Cross · white edges",
      "f2l-1": "Pair 1 · green–red pair → front-left slot · F2L 34 (std L' U L U2 L' U L) · 7 turns, optimal 5",
      "f2l-2": "Pair 2 · blue–red pair → back-left slot · AF2L 11 (a piece stuck in the front-right slot) · 9 turns, optimal 5",
      "f2l-3": "Pair 3 · green–orange pair → front-right slot · F2L 30 (std U' R U R' U' R U R') · 8 turns, optimal 7",
      "f2l-4": "Pair 4 · blue–orange pair → back-right slot · F2L 27 (std U' R' U2 R' F R F' R) · 8 turns, optimal 7",
      oll: "OLL 24",
      pll: "PLL V",
      auf: "AUF",
    });
    expect(f["f2l-1"].turnDeg).toBe(90);
    expect(f["f2l-3"].solvedBefore).toEqual(["FL", "BL"]);
    expect(f["f2l-4"].group).toBe("F2L");
  });

  it("while the solver works: the moves without the optimal", () => {
    const f = stepFocuses(r, r.cfop!, cases, null, facts.units);
    expect(f["f2l-1"].caption).toBe("Pair 1 · green–red pair → front-left slot · F2L 34 · 7 turns");
  });

  it("nothing for other methods", () => {
    expect(stepFocuses({ method: "Roux" }, r.cfop!, cases, null)).toEqual({});
  });
});
