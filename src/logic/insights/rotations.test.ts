import "../../testSetup";
import { describe, expect, it } from "bun:test";
import { computeFacts } from "./facts";
import { buildBaselines } from "./baselines";
import { buildVerdict } from "./verdict";
import { type RotationSpan, isRegrip, rotationSpans, unitRotations } from "./rotations";
import { solves } from "./testFixtures";
import type { SolveFacts } from "./types";
import type { HeldGrip, TrackSample } from "../orientationTrack";
import { qAxis, qMul } from "../stepFocus";

const rec = solves.s13;
const t = rec.moves.map((m) => m.relativeMs);
const plain = computeFacts(rec)!;
const unit = (f: SolveFacts, id: string) => f.units.find((u) => u.id === id)!;
const idleSum = (f: SolveFacts) => Object.values(f.budget.idle).reduce((a, x) => a + (x ?? 0), 0);
const withSpans = (spans: RotationSpan[]) => computeFacts(rec, rec.cfop, spans)!;
/** A span over the gap before raw move `i`, `pad` ms in from each end. */
const inGap = (i: number, move = "y", pad = 50): RotationSpan => ({ move, fromMs: t[i - 1] + pad, toMs: t[i] - pad, after: i });

const partitionHolds = (f: SolveFacts) => {
  expect(f.budget.turningMs + f.budget.mistakesMs + idleSum(f)).toBe(f.timeMs);
  for (const u of f.units) expect(u.lookMs + u.aufMs + u.pauseMs + u.turnMs + u.mistakeMs).toBe(u.totalMs);
};

describe("isRegrip", () => {
  it("y, y', y2 (and y y) are regrips; x, z and combinations with them are not", () => {
    for (const m of ["y", "y'", "y2", "y y"]) expect(isRegrip(m)).toBe(true);
    for (const m of ["x", "z'", "x y", "x2", ""]) expect(isRegrip(m)).toBe(false);
  });
});

describe("rotationSpans", () => {
  const grip = (rotation: string, rotationStart: number, start: number) => ({ rotation, rotationStart, start }) as HeldGrip;
  it("takes each recorded rotation's duration from the track's grip change with the same rotation, ending where it was recorded", () => {
    const grips = [grip("", 0, 0), grip("y", 2888, 3082), grip("y", 4443, 4726)];
    expect(rotationSpans([{ after: 13, t: 3082, move: "y" }, { after: 20, t: 4750, move: "y" }], grips)).toEqual([
      { move: "y", fromMs: 2888, toMs: 3082, after: 13 },
      { move: "y", fromMs: 4467, toMs: 4750, after: 20 },
    ]);
  });
  it("starts where the cube really began to turn — not where it left the old grip's rest (held tilted for a while)", () => {
    const tilt = qAxis(1, 0, 0, 30);
    const at = (t: number): TrackSample["q"] => (t <= 100 ? qAxis(1, 0, 0, 0) : t <= 900 ? tilt : qMul(qAxis(0, 1, 0, Math.min(90, ((t - 900) / 300) * 90)), tilt));
    const track: TrackSample[] = Array.from({ length: 14 }, (_, k) => ({ t: k * 100, q: at(k * 100) }));
    const grips = [grip("", 0, 0), grip("y", 200, 1200)];
    expect(rotationSpans([{ after: 5, t: 1200, move: "y" }], grips, track)).toEqual([{ move: "y", fromMs: 900, toMs: 1200, after: 5 }]);
    // without the track: the grip change's own start
    expect(rotationSpans([{ after: 5, t: 1200, move: "y" }], grips)[0].fromMs).toBe(200);
  });
  it("a rotation the track did not see (other rotation, too far) keeps no time", () => {
    const grips = [grip("", 0, 0), grip("y'", 1000, 1300)];
    expect(rotationSpans([{ after: 3, t: 1300, move: "y" }, { after: 9, t: 5000, move: "y'" }], grips)).toEqual([
      { move: "y", fromMs: 1300, toMs: 1300, after: 3 },
      { move: "y'", fromMs: 5000, toMs: 5000, after: 9 },
    ]);
  });
});

describe("computeFacts with rotations", () => {
  it("no rotation data: the facts are exactly as before (no rotation key, no rotation category)", () => {
    expect(computeFacts(rec, rec.cfop, null)).toEqual(plain);
    expect(plain.rotation).toBeUndefined();
    expect("rotation" in plain.budget.idle).toBe(false);
  });

  it("rotation data without regrips: a rotation category of 0, everything else unchanged", () => {
    const f = withSpans([]);
    expect(f.budget.idle.rotation).toBe(0);
    expect(f.rotation).toEqual({ by: {}, fromTurning: 0, list: [] });
    expect({ ...f.budget.idle, rotation: undefined }).toEqual({ ...plain.budget.idle, rotation: undefined });
  });

  it("a y before a pair's first move: its share of the gap is rotation (out of 'before F2L pairs', then turning); the pair's own split is as without; nothing is counted twice", () => {
    const p3 = unit(plain, "f2l-3");
    const s = p3.startMove!;
    const g = t[s] - t[s - 1];
    const f = withSpans([inGap(s)]);
    partitionHolds(f);
    // the span covers all but 100 ms of the gap: the rest is the turn
    expect(f.budget.idle.rotation).toBe(g - 100);
    expect(f.budget.idle.f2l_between).toBe(plain.budget.idle.f2l_between - p3.lookMs);
    expect(f.budget.turningMs).toBe(plain.budget.turningMs - 200);
    expect(f.budget.mistakesMs).toBe(plain.budget.mistakesMs);
    expect(f.rotation!.by).toEqual({ f2l_between: p3.lookMs });
    expect(f.rotation!.fromTurning).toBe(200);
    expect(f.rotation!.list).toEqual([{ unit: "f2l-3", move: "y", fromMs: t[s - 1] + 50, toMs: t[s] - 50, ms: g - 100, before: true, atMove: s }]);
    expect(unit(f, "f2l-3")).toEqual(p3); // per unit: inside Look / Turn, as without
    expect(unitRotations(f, "f2l-3")).toMatchObject({ count: 1, ms: g - 100, before: [{ move: "y" }], inside: [] });
    expect(unitRotations(plain, "f2l-3")).toBeNull();
  });

  it("a short y takes only what it overlaps; a y mid-pair comes out of 'inside F2L pairs'", () => {
    const p1 = unit(plain, "f2l-1");
    const s = p1.startMove!;
    const f = withSpans([{ move: "y'", fromMs: t[s - 1] + 100, toMs: t[s - 1] + 300, after: s }]);
    expect(f.budget.idle.rotation).toBe(200);
    // a long gap: the turn allowance is whole, the waiting gives it all
    expect(f.rotation!.by).toEqual({ f2l_between: 200 });
    expect(f.rotation!.fromTurning).toBe(0);
    partitionHolds(f);
    // a gap inside a pair with some waiting in it
    const mid = Array.from({ length: p1.endMove! - s }, (_, k) => s + 1 + k).find((i) => t[i] - t[i - 1] > 400);
    if (mid !== undefined) {
      const g = withSpans([inGap(mid, "y", 0)]);
      expect(g.rotation!.list[0]).toMatchObject({ unit: "f2l-1", before: false, ms: t[mid] - t[mid - 1] });
      expect(g.rotation!.by).toEqual({ f2l_inside: t[mid] - t[mid - 1] - 300 });
      expect(g.rotation!.fromTurning).toBe(300);
      partitionHolds(g);
    }
  });

  it("only the gap it ended in: a span reaching back over earlier moves takes nothing from their gaps", () => {
    const p3 = unit(plain, "f2l-3");
    const s = p3.startMove!;
    const f = withSpans([{ move: "y", fromMs: t[s - 4], toMs: t[s] - 50, after: s }]);
    const g = t[s] - t[s - 1];
    expect(f.budget.idle.rotation).toBe(g - 50);
    expect(f.rotation!.by).toEqual({ f2l_between: p3.lookMs });
    expect(unitRotations(f, "f2l-3")).toMatchObject({ count: 1, ms: g - 50, rotatingMs: t[s] - 50 - t[s - 4] });
    partitionHolds(f);
  });

  it("its gap is the one it was recorded in (after), not where it ended: a y ending just after the next move started (A8)", () => {
    const p3 = unit(plain, "f2l-3");
    const s = p3.startMove!;
    const g = t[s] - t[s - 1];
    const f = withSpans([{ move: "y", fromMs: t[s - 1] + 100, toMs: t[s] + 50, after: s }]);
    expect(f.rotation!.list).toEqual([{ unit: "f2l-3", move: "y", fromMs: t[s - 1] + 100, toMs: t[s] + 50, ms: g - 100, before: true, atMove: s }]);
    partitionHolds(f);
    // `after` out of range (an older record): the time decides
    const old = withSpans([{ move: "y", fromMs: t[s - 1] + 50, toMs: t[s] - 50, after: -1 }]);
    expect(old.rotation!.list[0]).toMatchObject({ atMove: s, ms: g - 100 });
  });

  it("x / z — and any rotation in OLL / PLL — are not regrips: nothing moves", () => {
    const oll = unit(plain, "oll").startMove!;
    const pll = unit(plain, "pll").startMove! + 3;
    const p3 = unit(plain, "f2l-3").startMove!;
    const f = withSpans([inGap(oll, "x"), inGap(oll), inGap(pll, "z'"), inGap(p3, "x y")]);
    expect(f.budget.idle.rotation).toBe(0);
    expect(f.rotation!.list).toEqual([]);
    expect({ ...f.budget.idle, rotation: undefined }).toEqual({ ...plain.budget.idle, rotation: undefined });
  });

  it("an undo's first gap: a regrip takes only its waiting (the turn is the undo's)", () => {
    const p2 = unit(plain, "f2l-2"); // its first move starts the undo (solve 13)
    const s = p2.startMove!;
    const f = withSpans([inGap(s)]);
    expect(f.budget.idle.rotation).toBe(p2.lookMs);
    expect(f.budget.turningMs).toBe(plain.budget.turningMs);
    expect(f.budget.mistakesMs).toBe(plain.budget.mistakesMs);
    expect(f.rotation!.fromTurning).toBe(0);
    partitionHolds(f);
  });

  it("a mistake's gaps are the mistake's: a y during an undo takes nothing from it", () => {
    const undo = plain.mistakes.find((m) => m.kind === "undo")!;
    const f = withSpans([inGap(undo.toMove, "y", 0)]);
    expect(f.budget.mistakesMs).toBe(plain.budget.mistakesMs);
    expect(f.budget.idle.rotation).toBe(0);
    expect(f.rotation!.list).toHaveLength(1); // still counted, the time is the mistake's
    partitionHolds(f);
  });
});

/** Copies of solve 13 as earlier gyroscope solves (rotation ms each) or solves without (null). */
function history(rotMs: (number | null)[]): SolveFacts[] {
  const p2 = unit(plain, "f2l-2").startMove!;
  return rotMs.map((ms, k) => {
    const base: SolveFacts = { ...plain, id: `h${k}`, endedAt: plain.endedAt - 1000 * (rotMs.length - k) };
    if (ms === null) return base;
    const f = computeFacts(rec, rec.cfop, [{ move: "y", fromMs: t[p2 - 1] + 300, toMs: t[p2 - 1] + 300 + ms, after: p2 }])!;
    return { ...f, id: `h${k}`, endedAt: base.endedAt };
  });
}

describe("baselines and verdict with rotations", () => {
  const p2 = unit(plain, "f2l-2").startMove!;
  const judged = (ms: number) => {
    const f = computeFacts(rec, rec.cfop, [{ move: "y", fromMs: t[p2 - 1] + 50, toMs: t[p2 - 1] + 50 + ms, after: p2 }, { move: "y'", fromMs: t[p2 - 1] + 60 + ms, toMs: t[p2 - 1] + 100 + ms, after: p2 }])!;
    return { ...f, endedAt: plain.endedAt + 1 };
  };

  it("a gyroscope solve's pauses and rotations are compared with gyroscope solves only; a solve without, with every solve's pauses as counted then", () => {
    const earlier = [...history([300, 300, 300, 300, 300, 300]), ...history([null, null, null])];
    const gyro = buildBaselines(plain.population, earlier, { rotations: true });
    expect(gyro.idle.rotation).toMatchObject({ median: 300, n: 6 });
    expect(gyro.idle.f2l_between.n).toBe(6);
    expect(gyro.idle.f2l_between.median).toBe(plain.budget.idle.f2l_between - 300);
    const none = buildBaselines(plain.population, earlier);
    expect(none.idle.rotation).toBeUndefined();
    // rotations put back: every solve's pause is the same as without gyro
    expect(none.idle.f2l_between).toMatchObject({ median: plain.budget.idle.f2l_between, mad: 0, n: 9 });
  });

  it("regrips well over the usual are a ✗ naming the pair; within it, none", () => {
    const earlier = history([300, 320, 280, 300, 310, 290, 300]);
    const slow = buildVerdict({ rec, facts: judged(1000), earlier });
    const item = [...slow.bad].find((x) => x.id === "rotation");
    expect(item).toBeDefined();
    const rot = judged(1000).budget.idle.rotation!;
    expect(item!.title).toBe(`2 rotations in pair 2, ${(rot / 1000).toFixed(2)} s`);
    expect(item!.ms).toBe(rot - 300);
    expect(item!.evidence).toContain("Y before its first move, y' before its first move.");
    expect(item!.evidence).toContain("your usual is 0.30 s (n=7, solves with the gyroscope)");
    expect(item!.unit).toBe("f2l-2");
    const fine = buildVerdict({ rec, facts: judged(400), earlier });
    expect(fine.bad.some((x) => x.id === "rotation")).toBe(false);
  });
});
