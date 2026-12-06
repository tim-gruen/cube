import { describe, expect, it } from "bun:test";
import { IDENTITY_GRIP, gripQuaternion, multiply, rotateGrip, type Quat } from "@wodzik/cubecore/bluetooth";
import { Q_SCALE, TrackSampler, angleBetween, decodeTrack, encodeTrack, orientationAt, tiltsAndRotations, type TrackSample } from "./orientationTrack";

/** A turn of `deg` degrees about the axis (x right, y up, z towards you). */
const turn = (axis: "x" | "y" | "z", deg: number): Quat => {
  const h = (deg * Math.PI) / 360;
  return { x: axis === "x" ? Math.sin(h) : 0, y: axis === "y" ? Math.sin(h) : 0, z: axis === "z" ? Math.sin(h) : 0, w: Math.cos(h) };
};

/** A track every 50 ms from `from` to `to` (ms), orientation `at(t)`. */
const track = (from: number, to: number, at: (t: number) => Quat): TrackSample[] => {
  const out: TrackSample[] = [];
  for (let t = from; t <= to; t += 50) out.push({ t, q: at(t) });
  return out;
};
const moveTimes = (...ts: number[]) => ts.map((relativeMs) => ({ relativeMs }));

// Held tilted towards the solver (top towards them) — as most hold a cube.
const hold = turn("x", 15);
const ramp = (t: number, t0: number, t1: number) => Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));

describe("orientation track encoding", () => {
  it("round-trips within the quantization", () => {
    const samples = track(0, 3000, (t) => multiply(turn("y", t / 10), turn("x", Math.sin(t / 300) * 30)));
    // A sign flip on the way (the same orientation) must not matter.
    samples[10] = { t: samples[10].t, q: { x: -samples[10].q.x, y: -samples[10].q.y, z: -samples[10].q.z, w: -samples[10].q.w } };
    const back = decodeTrack(encodeTrack(samples));
    expect(back.length).toBe(samples.length);
    back.forEach((s, i) => {
      expect(s.t).toBe(samples[i].t);
      expect(angleBetween(s.q, samples[i].q)).toBeLessThan(0.05);
    });
    expect(Q_SCALE).toBeGreaterThan(1000);
  });

  it("is compact (a 20 s solve at 20 Hz in a few KB)", () => {
    const samples = track(0, 20000, (t) => multiply(turn("y", t / 40), turn("x", 15 + Math.sin(t / 200) * 5)));
    const encoded = encodeTrack(samples);
    expect(encoded.length).toBeLessThan(samples.length * 12);
  });

  it("empty and malformed tracks", () => {
    expect(decodeTrack(encodeTrack([]))).toEqual([]);
    expect(() => decodeTrack(btoa("\x09"))).toThrow();
  });

  it("samples at most every 50 ms and drops readings after the end", () => {
    const s = new TrackSampler();
    for (let t = 0; t <= 1000; t += 10) s.push(t, hold);
    expect(s.samples.length).toBe(21);
    expect(s.until(500).at(-1)!.t).toBe(500);
  });
});

describe("tiltsAndRotations", () => {
  it("one grip, held tilted: no tilts", () => {
    const r = tiltsAndRotations(track(0, 2000, () => hold), moveTimes(100, 200, 300));
    expect(r.grips.map((g) => [g.label, g.rotation, g.moves])).toEqual([["U/F", "", 3]]);
    expect(r.tilts).toEqual([]);
  });

  it("a look at the back: out 30° and back, no moves", () => {
    // y-tilt of 30° between 1000 and 1600 ms.
    const at = (t: number) => {
      const a = t < 1000 || t > 1600 ? 0 : 30 * Math.sin(((t - 1000) / 600) * Math.PI);
      return multiply(turn("y", a), hold);
    };
    const r = tiltsAndRotations(track(0, 3000, at), moveTimes(200, 400, 600, 2000, 2200));
    expect(r.grips.length).toBe(1);
    expect(r.tilts.length).toBe(1);
    const tilt = r.tilts[0];
    expect(tilt.maxDeg).toBeGreaterThan(28);
    expect(tilt.maxDeg).toBeLessThan(31);
    expect(tilt.start).toBeGreaterThanOrEqual(1000);
    expect(tilt.end).toBeLessThanOrEqual(1600);
    expect(tilt.moves).toBe(0);
    expect(tilt.label).toBe("U/F");
  });

  it("a small wobble is not a tilt", () => {
    const at = (t: number) => multiply(turn("y", 10 * Math.sin(t / 100)), hold);
    expect(tiltsAndRotations(track(0, 2000, at), moveTimes(100)).tilts).toEqual([]);
  });

  it("a y held while turning: a rotation, with when it started", () => {
    // y (90° about the vertical, the right face comes to the front) from 1000 to 1300 ms.
    const at = (t: number) => multiply(turn("y", -90 * ramp(t, 1000, 1300)), hold);
    const r = tiltsAndRotations(track(0, 3000, at), moveTimes(200, 400, 1500, 1700, 1900));
    expect(r.grips.map((g) => [g.label, g.rotation, g.moves])).toEqual([
      ["U/F", "", 2],
      [rotateGrip(IDENTITY_GRIP, "y").face.U + "/" + rotateGrip(IDENTITY_GRIP, "y").face.F, "y", 3],
    ]);
    expect(r.grips[1].rotationStart).toBeGreaterThanOrEqual(950);
    expect(r.grips[1].rotationStart).toBeLessThanOrEqual(1050);
    expect(r.grips[1].start).toBeLessThan(1300);
    expect(r.tilts).toEqual([]);
  });

  it("a big look held briefly then back: two rotations, the middle grip without moves", () => {
    const at = (t: number) => multiply(turn("y", -90 * (ramp(t, 1000, 1200) - ramp(t, 1600, 1800))), hold);
    const r = tiltsAndRotations(track(0, 3000, at), moveTimes(200, 2200));
    expect(r.grips.map((g) => [g.rotation, g.moves])).toEqual([
      ["", 1],
      ["y", 0],
      ["y'", 1],
    ]);
  });

  it("an exact grip's orientation is its own rest", () => {
    const g = rotateGrip(IDENTITY_GRIP, "x");
    const r = tiltsAndRotations(track(0, 500, () => gripQuaternion(g)), []);
    expect(r.grips[0].label).toBe(`${g.face.U}/${g.face.F}`);
  });
});

describe("orientationAt", () => {
  const yDeg = (deg: number) => ({ x: 0, y: Math.sin((deg * Math.PI) / 360), z: 0, w: Math.cos((deg * Math.PI) / 360) });
  const track = [
    { t: 100, q: yDeg(0) },
    { t: 200, q: yDeg(90) },
    // stored with the other sign: the same orientation, interpolated the short way
    { t: 300, q: { x: -0, y: -yDeg(180).y, z: -0, w: -yDeg(180).w } },
  ];
  const deg = (q: { y: number; w: number } | null) => Math.round((2 * Math.atan2(Math.abs(q!.y), Math.abs(q!.w)) * 180) / Math.PI);
  it("holds the first sample before it and the last after it", () => {
    expect(orientationAt(track, 0)).toEqual(track[0].q);
    expect(orientationAt(track, 999)).toEqual(track[2].q);
    expect(orientationAt([], 50)).toBeNull();
  });
  it("slerps between the two samples around the moment", () => {
    expect(deg(orientationAt(track, 150))).toBe(45);
    expect(deg(orientationAt(track, 175))).toBe(68);
    expect(deg(orientationAt(track, 250))).toBe(135);
  });
});
